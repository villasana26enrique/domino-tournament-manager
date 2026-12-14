-- Migración 002: Agrega el formato 'individual_swiss' a la tabla tournaments
-- Conservando registros y relaciones existentes.

CREATE TABLE tournaments_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  modality TEXT NOT NULL DEFAULT 'individual_rotating_pairs',
  format TEXT NOT NULL CHECK (format IN ('rounds_all_play', 'qualifying_elimination', 'individual_swiss')),
  scheduling_mode TEXT NOT NULL CHECK (scheduling_mode IN ('hybrid_competitive', 'fixed_schedule')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'ready', 'in_progress', 'completed', 'cancelled')),
  seed TEXT NOT NULL,
  planned_rounds INTEGER NOT NULL CHECK (planned_rounds >= 1),
  current_round_number INTEGER NOT NULL DEFAULT 0,
  elimination_stages_json TEXT,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL
);

INSERT INTO tournaments_new (
  id, name, modality, format, scheduling_mode, status, seed,
  planned_rounds, current_round_number, elimination_stages_json,
  payload_json, created_at, started_at, completed_at, updated_at
)
SELECT
  id, name, modality, format, scheduling_mode, status, seed,
  planned_rounds, current_round_number, elimination_stages_json,
  payload_json, created_at, started_at, completed_at, updated_at
FROM tournaments;

DROP TABLE tournaments;
ALTER TABLE tournaments_new RENAME TO tournaments;
