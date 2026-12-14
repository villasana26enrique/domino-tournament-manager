use rusqlite::{backup::Backup, params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use thiserror::Error;

const MIGRATION_001: &str = include_str!("../../migrations/001_initial.sql");
const MIGRATION_002: &str = include_str!("../../migrations/002_individual_swiss_format.sql");

#[derive(Debug, Error)]
pub enum DbError {
    #[error("Error de SQLite: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("Error de serialización JSON: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Error de E/S en almacenamiento local: {0}")]
    Io(#[from] std::io::Error),
    #[error("Error de bloqueo interno en base de datos")]
    LockPoisoned,
    #[error("Operación inválida: {0}")]
    InvalidOperation(String),
    #[error("STORAGE_CONFLICT: {0}")]
    StorageConflict(String),
}

fn default_modality() -> String {
    "individual_rotating_pairs".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TournamentEnvelope {
    pub id: String,
    pub name: String,
    #[serde(default = "default_modality")]
    pub modality: String,
    pub status: String,
    pub seed: String,
    pub planned_rounds: i64,
    pub current_round_number: i64,
    pub created_at: String,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub updated_at: String,
    #[serde(default)]
    pub expected_updated_at: Option<String>,
    pub config: TournamentConfigRow,
    pub rule_snapshot: Option<serde_json::Value>,
    pub elimination_stages: Option<serde_json::Value>,
    pub payload_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TournamentConfigRow {
    pub format: String,
    pub scheduling_mode: String,
    pub target_score: i64,
    pub round_duration_seconds: i64,
    pub warning_before_end_seconds: i64,
    pub max_physical_tables: Option<i64>,
    pub tie_resolution_rule: String,
    pub final_tie_breaker: String,
    pub allow_competitive_pairing: bool,
}

pub struct Database {
    conn: Mutex<Connection>,
    db_path: PathBuf,
}

impl Database {
    pub fn open(db_path: impl AsRef<Path>) -> Result<Self, DbError> {
        let path = db_path.as_ref().to_path_buf();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let conn = Connection::open(&path)?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;
            PRAGMA synchronous = FULL;
            PRAGMA busy_timeout = 5000;
            ",
        )?;

        let db = Self {
            conn: Mutex::new(conn),
            db_path: path,
        };
        db.run_migrations()?;
        Ok(db)
    }

    fn run_migrations(&self) -> Result<(), DbError> {
        let mut conn = self.conn.lock().map_err(|_| DbError::LockPoisoned)?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL
            );",
        )?;

        let applied: Option<i64> = conn
            .query_row(
                "SELECT version FROM schema_migrations WHERE version = 1",
                [],
                |row| row.get(0),
            )
            .optional()?;

        if applied.is_none() {
            let tx = conn.transaction()?;
            tx.execute_batch(MIGRATION_001)?;
            tx.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (1, datetime('now'))",
                [],
            )?;
            tx.commit()?;
        }

        let applied_v2: Option<i64> = conn
            .query_row(
                "SELECT version FROM schema_migrations WHERE version = 2",
                [],
                |row| row.get(0),
            )
            .optional()?;

        if applied_v2.is_none() {
            conn.execute_batch("PRAGMA foreign_keys = OFF;")?;
            let migration_result = (|| -> Result<(), DbError> {
                let tx = conn.transaction()?;
                tx.execute_batch(MIGRATION_002)?;
                tx.execute(
                    "INSERT INTO schema_migrations (version, applied_at) VALUES (2, datetime('now'))",
                    [],
                )?;
                tx.commit()?;
                Ok(())
            })();
            conn.execute_batch("PRAGMA foreign_keys = ON;")?;
            migration_result?;
        }

        Ok(())
    }

    /// Saves a tournament record atomically inside a single SQLite transaction.
    pub fn save_tournament(&self, envelope: &TournamentEnvelope) -> Result<(), DbError> {
        let mut conn = self.conn.lock().map_err(|_| DbError::LockPoisoned)?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;

        let stages_json = envelope
            .elimination_stages
            .as_ref()
            .map(serde_json::to_string)
            .transpose()?;

        if let Some(expected_updated_at) = envelope.expected_updated_at.as_deref() {
            let rows_affected = tx.execute(
                "
                UPDATE tournaments SET
                    name = ?2,
                    modality = ?3,
                    format = ?4,
                    scheduling_mode = ?5,
                    status = ?6,
                    seed = ?7,
                    planned_rounds = ?8,
                    current_round_number = ?9,
                    elimination_stages_json = ?10,
                    payload_json = ?11,
                    started_at = ?12,
                    completed_at = ?13,
                    updated_at = ?14
                WHERE id = ?1 AND updated_at = ?15
                ",
                params![
                    envelope.id,
                    envelope.name,
                    envelope.modality,
                    envelope.config.format,
                    envelope.config.scheduling_mode,
                    envelope.status,
                    envelope.seed,
                    envelope.planned_rounds,
                    envelope.current_round_number,
                    stages_json,
                    envelope.payload_json,
                    envelope.started_at,
                    envelope.completed_at,
                    envelope.updated_at,
                    expected_updated_at,
                ],
            )?;
            if rows_affected == 0 {
                return Err(DbError::StorageConflict(format!(
                    "Conflicto de concurrencia al guardar el torneo '{}' (versión esperada: {}).",
                    envelope.id, expected_updated_at
                )));
            }
        } else {
            tx.execute(
                "
                INSERT INTO tournaments (
                    id, name, modality, format, scheduling_mode, status, seed,
                    planned_rounds, current_round_number, elimination_stages_json,
                    payload_json, created_at, started_at, completed_at, updated_at
                )
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    modality = excluded.modality,
                    format = excluded.format,
                    scheduling_mode = excluded.scheduling_mode,
                    status = excluded.status,
                    seed = excluded.seed,
                    planned_rounds = excluded.planned_rounds,
                    current_round_number = excluded.current_round_number,
                    elimination_stages_json = excluded.elimination_stages_json,
                    payload_json = excluded.payload_json,
                    started_at = excluded.started_at,
                    completed_at = excluded.completed_at,
                    updated_at = excluded.updated_at
                ",
                params![
                    envelope.id,
                    envelope.name,
                    envelope.modality,
                    envelope.config.format,
                    envelope.config.scheduling_mode,
                    envelope.status,
                    envelope.seed,
                    envelope.planned_rounds,
                    envelope.current_round_number,
                    stages_json,
                    envelope.payload_json,
                    envelope.created_at,
                    envelope.started_at,
                    envelope.completed_at,
                    envelope.updated_at,
                ],
            )?;
        }

        let ranking_mode = if envelope.config.format == "rounds_all_play" {
            "equal_games"
        } else {
            "unequal_games"
        };

        tx.execute(
            "
            INSERT INTO tournament_configurations (
                tournament_id, target_score, round_duration_seconds, warning_before_end_seconds,
                max_physical_tables, tie_resolution_rule, final_tie_breaker, ranking_mode,
                allow_competitive_pairing
            )
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
            ON CONFLICT(tournament_id) DO UPDATE SET
                target_score = excluded.target_score,
                round_duration_seconds = excluded.round_duration_seconds,
                warning_before_end_seconds = excluded.warning_before_end_seconds,
                max_physical_tables = excluded.max_physical_tables,
                tie_resolution_rule = excluded.tie_resolution_rule,
                final_tie_breaker = excluded.final_tie_breaker,
                ranking_mode = excluded.ranking_mode,
                allow_competitive_pairing = excluded.allow_competitive_pairing
            ",
            params![
                envelope.id,
                envelope.config.target_score,
                envelope.config.round_duration_seconds,
                envelope.config.warning_before_end_seconds,
                envelope.config.max_physical_tables,
                envelope.config.tie_resolution_rule,
                envelope.config.final_tie_breaker,
                ranking_mode,
                if envelope.config.allow_competitive_pairing { 1 } else { 0 },
            ],
        )?;

        if let Some(snapshot) = &envelope.rule_snapshot {
            let exists: Option<String> = tx
                .query_row(
                    "SELECT tournament_id FROM tournament_rule_snapshots WHERE tournament_id = ?1",
                    params![envelope.id],
                    |row| row.get(0),
                )
                .optional()?;

            // Rule snapshots are immutable once accepted at tournament start
            if exists.is_none() {
                let version = snapshot
                    .get("version")
                    .and_then(|v| v.as_str())
                    .unwrap_or("1.1.0");
                let summary = snapshot
                    .get("summary")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let rendered_md = snapshot
                    .get("renderedMarkdown")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let structured_json = serde_json::to_string(snapshot)?;
                let accepted_at = envelope
                    .started_at
                    .as_deref()
                    .unwrap_or(&envelope.updated_at);

                tx.execute(
                    "
                    INSERT INTO tournament_rule_snapshots (
                        tournament_id, rules_version, structured_rules_json,
                        rendered_text_md, explanation_summary, accepted_at
                    )
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                    ",
                    params![
                        envelope.id,
                        version,
                        structured_json,
                        rendered_md,
                        summary,
                        accepted_at
                    ],
                )?;
            }
        }

        tx.commit()?;
        Ok(())
    }

    pub fn get_tournament_payload(&self, id: &str) -> Result<Option<String>, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::LockPoisoned)?;
        let payload = conn
            .query_row(
                "SELECT payload_json FROM tournaments WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()?;
        Ok(payload)
    }

    pub fn list_tournament_payloads(&self) -> Result<Vec<String>, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::LockPoisoned)?;
        let mut stmt =
            conn.prepare("SELECT payload_json FROM tournaments ORDER BY updated_at DESC")?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn delete_draft(&self, id: &str) -> Result<(), DbError> {
        let mut conn = self.conn.lock().map_err(|_| DbError::LockPoisoned)?;
        let tx = conn.transaction()?;

        let status: Option<String> = tx
            .query_row(
                "SELECT status FROM tournaments WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()?;

        match status.as_deref() {
            None => return Ok(()),
            Some("draft") | Some("ready") => {
                tx.execute("DELETE FROM tournaments WHERE id = ?1", params![id])?;
                tx.commit()?;
                Ok(())
            }
            Some(other) => Err(DbError::InvalidOperation(format!(
                "Solo se pueden eliminar torneos en borrador (estado actual: {other})"
            ))),
        }
    }

    /// Deletes any tournament regardless of status (when explicitly confirmed by organizer).
    pub fn delete_tournament(&self, id: &str) -> Result<(), DbError> {
        let mut conn = self.conn.lock().map_err(|_| DbError::LockPoisoned)?;
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM tournaments WHERE id = ?1", params![id])?;
        tx.commit()?;
        Ok(())
    }

    /// Creates a consistent hot backup using the SQLite Online Backup API.
    pub fn backup_to(&self, destination: impl AsRef<Path>) -> Result<(), DbError> {
        let dest_path = destination.as_ref();
        if let Some(parent) = dest_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let src_conn = self.conn.lock().map_err(|_| DbError::LockPoisoned)?;
        let mut dst_conn = Connection::open(dest_path)?;
        let backup = Backup::new(&src_conn, &mut dst_conn)?;
        backup.run_to_completion(100, Duration::from_millis(10), None)?;
        Ok(())
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Barrier};
    use tempfile::tempdir;

    fn sample_envelope(id: &str, status: &str) -> TournamentEnvelope {
        TournamentEnvelope {
            id: id.to_string(),
            name: "Copa Vecinos".to_string(),
            modality: "individual_rotating_pairs".to_string(),
            status: status.to_string(),
            seed: "seed-42".to_string(),
            planned_rounds: 5,
            current_round_number: 0,
            created_at: "2026-11-27T12:00:00Z".to_string(),
            started_at: None,
            completed_at: None,
            updated_at: "2026-11-27T12:00:00Z".to_string(),
            expected_updated_at: None,
            config: TournamentConfigRow {
                format: "rounds_all_play".to_string(),
                scheduling_mode: "hybrid_competitive".to_string(),
                target_score: 100,
                round_duration_seconds: 1500,
                warning_before_end_seconds: 300,
                max_physical_tables: None,
                tie_resolution_rule: "allow_draw_on_time".to_string(),
                final_tie_breaker: "playoff_match".to_string(),
                allow_competitive_pairing: true,
            },
            rule_snapshot: None,
            elimination_stages: None,
            payload_json: format!("{{\"id\":\"{id}\",\"name\":\"Copa Vecinos\"}}"),
        }
    }

    #[test]
    fn opens_with_wal_and_runs_idempotent_migrations() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("data.db");

        let db = Database::open(&path).unwrap();
        drop(db);
        // Re-opening must be idempotent
        let db2 = Database::open(&path).unwrap();

        let conn = db2.conn.lock().unwrap();
        let mode: String = conn
            .query_row("PRAGMA journal_mode;", [], |row| row.get(0))
            .unwrap();
        assert_eq!(mode.to_lowercase(), "wal");
    }

    #[test]
    fn saves_lists_and_protects_started_tournaments_from_deletion() {
        let dir = tempdir().unwrap();
        let db = Database::open(dir.path().join("data.db")).unwrap();

        let draft = sample_envelope("trn-1", "draft");
        db.save_tournament(&draft).unwrap();
        assert_eq!(db.list_tournament_payloads().unwrap().len(), 1);
        assert!(db.get_tournament_payload("trn-1").unwrap().is_some());

        let started = sample_envelope("trn-2", "in_progress");
        db.save_tournament(&started).unwrap();

        assert!(db.delete_draft("trn-2").is_err());
        db.delete_draft("trn-1").unwrap();
        assert!(db.get_tournament_payload("trn-1").unwrap().is_none());

        db.delete_tournament("trn-2").unwrap();
        assert!(db.get_tournament_payload("trn-2").unwrap().is_none());
    }

    #[test]
    fn enforces_match_draw_on_time_check_constraint() {
        let dir = tempdir().unwrap();
        let db = Database::open(dir.path().join("data.db")).unwrap();
        let env = sample_envelope("trn-check", "in_progress");
        db.save_tournament(&env).unwrap();

        let conn = db.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO rounds (id, tournament_id, round_number, phase, stage_name, status, duration_seconds)
             VALUES ('r1', 'trn-check', 1, 'regular', 'Ronda 1', 'recording_results', 1500)",
            [],
        )
        .unwrap();

        // Draw on time_expired MUST succeed (ADR-002)
        conn.execute(
            "INSERT INTO matches (id, round_id, table_number, status, pair_a_score, pair_b_score, winner_pair, outcome, ended_by)
             VALUES ('m1', 'r1', 1, 'completed', 64, 64, NULL, 'draw', 'time_expired')",
            [],
        )
        .unwrap();

        // Draw on target_score MUST fail CHECK constraint
        let bad = conn.execute(
            "INSERT INTO matches (id, round_id, table_number, status, pair_a_score, pair_b_score, winner_pair, outcome, ended_by)
             VALUES ('m2', 'r1', 2, 'completed', 100, 100, NULL, 'draw', 'target_score')",
            [],
        );
        assert!(bad.is_err());
    }

    #[test]
    fn creates_consistent_hot_backup() {
        let dir = tempdir().unwrap();
        let db = Database::open(dir.path().join("data.db")).unwrap();
        db.save_tournament(&sample_envelope("trn-bk", "draft")).unwrap();

        let backup_path = dir.path().join("backups/data-backup.db");
        db.backup_to(&backup_path).unwrap();

        let restored = Database::open(&backup_path).unwrap();
        assert!(restored.get_tournament_payload("trn-bk").unwrap().is_some());
    }

    #[test]
    fn saves_and_reloads_fixed_pairs_tournaments() {
        let dir = tempdir().unwrap();
        let db = Database::open(dir.path().join("data.db")).unwrap();

        let mut fp = sample_envelope("trn-fp", "in_progress");
        fp.modality = "fixed_pairs".to_string();
        fp.config.scheduling_mode = "fixed_schedule".to_string();
        fp.payload_json =
            r#"{"id":"trn-fp","name":"Copa Parejas","modality":"fixed_pairs"}"#.to_string();
        db.save_tournament(&fp).unwrap();

        let loaded = db.get_tournament_payload("trn-fp").unwrap().unwrap();
        assert!(loaded.contains("\"modality\":\"fixed_pairs\""));

        let conn = db.conn.lock().unwrap();
        let stored_modality: String = conn
            .query_row(
                "SELECT modality FROM tournaments WHERE id = 'trn-fp'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(stored_modality, "fixed_pairs");
    }

    #[test]
    fn rejects_stale_or_missing_expected_updated_at_atomically() {
        let dir = tempdir().unwrap();
        let db = Database::open(dir.path().join("data.db")).unwrap();

        // Missing tournament with expected_updated_at MUST fail and not insert
        let mut missing = sample_envelope("trn-missing", "in_progress");
        missing.expected_updated_at = Some("2026-12-07T12:00:00Z".to_string());
        let err_missing = db.save_tournament(&missing).unwrap_err();
        assert!(matches!(err_missing, DbError::StorageConflict(_)));
        assert!(db.get_tournament_payload("trn-missing").unwrap().is_none());

        // Normal initial save without expected_updated_at succeeds
        let mut v1 = sample_envelope("trn-cas", "in_progress");
        v1.updated_at = "2026-12-07T12:00:00Z".to_string();
        v1.payload_json = r#"{"id":"trn-cas","version":1}"#.to_string();
        db.save_tournament(&v1).unwrap();

        // Guarded update matching v1.updated_at succeeds cleanly and updates config too
        let mut v2 = sample_envelope("trn-cas", "in_progress");
        v2.updated_at = "2026-12-07T12:01:00Z".to_string();
        v2.expected_updated_at = Some("2026-12-07T12:00:00Z".to_string());
        v2.config.target_score = 150;
        v2.payload_json = r#"{"id":"trn-cas","version":2}"#.to_string();
        db.save_tournament(&v2).unwrap();

        // Stale update still expecting v1 MUST fail with STORAGE_CONFLICT and roll back config changes
        let mut stale = sample_envelope("trn-cas", "completed");
        stale.updated_at = "2026-12-07T12:02:00Z".to_string();
        stale.expected_updated_at = Some("2026-12-07T12:00:00Z".to_string());
        stale.config.target_score = 200;
        stale.payload_json = r#"{"id":"trn-cas","version":999}"#.to_string();
        let err_stale = db.save_tournament(&stale).unwrap_err();
        assert!(matches!(err_stale, DbError::StorageConflict(_)));
        assert!(err_stale.to_string().starts_with("STORAGE_CONFLICT:"));

        // Database still holds v2 in both tournaments and tournament_configurations
        assert_eq!(
            db.get_tournament_payload("trn-cas").unwrap().unwrap(),
            r#"{"id":"trn-cas","version":2}"#
        );
        let conn = db.conn.lock().unwrap();
        let (stored_updated_at, stored_target): (String, i64) = conn
            .query_row(
                "SELECT t.updated_at, c.target_score
                 FROM tournaments t
                 JOIN tournament_configurations c ON c.tournament_id = t.id
                 WHERE t.id = 'trn-cas'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(stored_updated_at, "2026-12-07T12:01:00Z");
        assert_eq!(stored_target, 150);
        drop(conn);

        // Normal overwrite without expected_updated_at remains backwards-compatible
        let mut unguarded = sample_envelope("trn-cas", "completed");
        unguarded.updated_at = "2026-12-07T12:03:00Z".to_string();
        unguarded.expected_updated_at = None;
        unguarded.payload_json = r#"{"id":"trn-cas","version":3}"#.to_string();
        db.save_tournament(&unguarded).unwrap();
        assert_eq!(
            db.get_tournament_payload("trn-cas").unwrap().unwrap(),
            r#"{"id":"trn-cas","version":3}"#
        );

        // Deserializing legacy JSON payloads without expectedUpdatedAt defaults to None
        let raw_json = serde_json::json!({
            "id": "trn-legacy",
            "name": "Legacy",
            "status": "draft",
            "seed": "s1",
            "plannedRounds": 3,
            "currentRoundNumber": 0,
            "createdAt": "2026-12-07T12:00:00Z",
            "startedAt": null,
            "completedAt": null,
            "updatedAt": "2026-12-07T12:00:00Z",
            "config": {
                "format": "rounds_all_play",
                "schedulingMode": "hybrid_competitive",
                "targetScore": 100,
                "roundDurationSeconds": 1500,
                "warningBeforeEndSeconds": 300,
                "maxPhysicalTables": null,
                "tieResolutionRule": "allow_draw_on_time",
                "finalTieBreaker": "playoff_match",
                "allowCompetitivePairing": true
            },
            "ruleSnapshot": null,
            "eliminationStages": null,
            "payloadJson": "{}"
        });
        let deserialized: TournamentEnvelope = serde_json::from_value(raw_json).unwrap();
        assert_eq!(deserialized.expected_updated_at, None);
    }

    #[test]
    fn serializes_concurrent_writes_across_connections_with_expected_updated_at() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("concurrent.db");

        let db_seed = Database::open(&db_path).unwrap();
        let mut initial = sample_envelope("trn-race", "in_progress");
        initial.updated_at = "2026-12-07T12:00:00Z".to_string();
        initial.payload_json = r#"{"winner":"initial"}"#.to_string();
        db_seed.save_tournament(&initial).unwrap();

        let db_a = Database::open(&db_path).unwrap();
        let db_b = Database::open(&db_path).unwrap();
        let barrier = Arc::new(Barrier::new(2));

        let mut env_a = sample_envelope("trn-race", "in_progress");
        env_a.updated_at = "2026-12-07T12:01:00Z".to_string();
        env_a.expected_updated_at = Some("2026-12-07T12:00:00Z".to_string());
        env_a.payload_json = r#"{"winner":"thread_a"}"#.to_string();

        let mut env_b = sample_envelope("trn-race", "in_progress");
        env_b.updated_at = "2026-12-07T12:01:05Z".to_string();
        env_b.expected_updated_at = Some("2026-12-07T12:00:00Z".to_string());
        env_b.payload_json = r#"{"winner":"thread_b"}"#.to_string();

        let barrier_a = Arc::clone(&barrier);
        let handle_a = std::thread::spawn(move || {
            barrier_a.wait();
            db_a.save_tournament(&env_a)
        });

        let barrier_b = Arc::clone(&barrier);
        let handle_b = std::thread::spawn(move || {
            barrier_b.wait();
            db_b.save_tournament(&env_b)
        });

        let res_a = handle_a.join().unwrap();
        let res_b = handle_b.join().unwrap();

        match (res_a, res_b) {
            (Ok(()), Err(DbError::StorageConflict(_))) => {
                assert_eq!(
                    db_seed.get_tournament_payload("trn-race").unwrap().unwrap(),
                    r#"{"winner":"thread_a"}"#
                );
            }
            (Err(DbError::StorageConflict(_)), Ok(())) => {
                assert_eq!(
                    db_seed.get_tournament_payload("trn-race").unwrap().unwrap(),
                    r#"{"winner":"thread_b"}"#
                );
            }
            other => panic!("Expected exactly 1 winner and 1 StorageConflict, got: {other:?}"),
        }
    }

    #[test]
    fn saves_and_reloads_individual_swiss_format() {
        let dir = tempdir().unwrap();
        let db = Database::open(dir.path().join("swiss_ind.db")).unwrap();

        let mut trn = sample_envelope("trn-ind-sw", "in_progress");
        trn.config.format = "individual_swiss".to_string();
        trn.config.scheduling_mode = "hybrid_competitive".to_string();
        trn.payload_json = r#"{"id":"trn-ind-sw","config":{"format":"individual_swiss"}}"#.to_string();
        db.save_tournament(&trn).unwrap();

        let loaded = db.get_tournament_payload("trn-ind-sw").unwrap().unwrap();
        assert!(loaded.contains("\"format\":\"individual_swiss\""));

        let conn = db.conn.lock().unwrap();
        let stored_format: String = conn
            .query_row(
                "SELECT format FROM tournaments WHERE id = 'trn-ind-sw'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(stored_format, "individual_swiss");
    }

    #[test]
    fn migrates_v1_database_with_existing_data_to_v2_and_allows_individual_swiss() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("legacy_v1.db");

        {
            let conn = Connection::open(&db_path).unwrap();
            conn.execute_batch(
                "PRAGMA foreign_keys = ON;
                 CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);",
            )
            .unwrap();
            conn.execute_batch(MIGRATION_001).unwrap();
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (1, datetime('now'))",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO tournaments (id, name, modality, format, scheduling_mode, status, seed, planned_rounds, current_round_number, payload_json, created_at, updated_at)
                 VALUES ('trn-v1', 'Legacy V1', 'individual_rotating_pairs', 'rounds_all_play', 'hybrid_competitive', 'completed', 's1', 5, 5, '{}', '2026-12-01T10:00:00Z', '2026-12-01T12:00:00Z')",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO tournament_configurations (tournament_id, ranking_mode) VALUES ('trn-v1', 'equal_games')",
                [],
            )
            .unwrap();
        }

        let db = Database::open(&db_path).unwrap();

        // Existing v1 row and child config remain intact and foreign_key_check is clean
        assert_eq!(db.get_tournament_payload("trn-v1").unwrap().as_deref(), Some("{}"));
        {
            let conn = db.conn.lock().unwrap();
            let fk_errors: i64 = conn
                .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| row.get(0))
                .unwrap();
            assert_eq!(fk_errors, 0);
            let v2_applied: i64 = conn
                .query_row("SELECT version FROM schema_migrations WHERE version = 2", [], |row| row.get(0))
                .unwrap();
            assert_eq!(v2_applied, 2);
        }

        // Now saving an individual_swiss record works on migrated DB
        let mut trn_sw = sample_envelope("trn-v2-sw", "in_progress");
        trn_sw.config.format = "individual_swiss".to_string();
        trn_sw.payload_json = r#"{"id":"trn-v2-sw","format":"individual_swiss"}"#.to_string();
        db.save_tournament(&trn_sw).unwrap();
        assert_eq!(
            db.get_tournament_payload("trn-v2-sw").unwrap().as_deref(),
            Some(r#"{"id":"trn-v2-sw","format":"individual_swiss"}"#)
        );
    }
}
