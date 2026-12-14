import { z } from 'zod';
import {
  DEFAULT_TOURNAMENT_CONFIG,
  DomainValidationError,
  InvalidTournamentStateError,
  SeededRng,
  SwissPairingError,
  buildTournamentHistory,
  calculateFixedPairStandings,
  calculateIndividualSwissStandings,
  calculateStandings,
  computeTimerSnapshot,
  drawRandomFixedPairs,
  forceExpireRoundTimer,
  formatFixedPairDisplayName,
  generateFixedPairsRoundRobinSchedule,
  generateFixedPairsSwissCycle,
  generateIndividualSwissCycle,
  generateRound,
  getIndividualSwissRoundsPlan,
  getSwissRoundsPlan,
  markExpiredFired,
  markWarningFired,
  parseFixedPairsBulkInput,
  pauseRoundTimer as pauseTimerState,
  planFixedPairsTournament,
  planTournament,
  replanRemainingByes,
  resolveFinalChampion,
  resolveFixedPairChampion,
  resolveStageAdvancement,
  selectQualifyingRound2Byes,
  startOrResumeRoundTimer,
  substituteParticipant,
  validateMatchScore,
  validateTournamentConfig,
  type CompletedRound,
  type EarlyTerminationInfo,
  type FixedPair,
  type FixedPairChampionSummary,
  type FixedPairsFormat,
  type FixedPairStandingRow,
  type GeneratedRound,
  type MatchEndReason,
  type PairFormationMode,
  type Participant,
  type RankingMode,
  type RecordedMatch,
  type RoundTimerState,
  type StandingRow,
  type TournamentConfig,
  type TournamentModality,
  type TournamentPlan
} from '../core/index.js';
import {
  getTournamentModality,
  type PersistedMatch,
  type PersistedRound,
  type ResultAuditLog,
  type TournamentRecord,
  type TournamentRepository
} from './ports/tournament-repository.js';

export interface TournamentServiceDependencies {
  repository: TournamentRepository;
  generateId?: (prefix: string) => string;
  nowIso?: () => string;
  nowUtcMs?: () => number;
}

export interface RecordMatchResultInput {
  /** Version visible when the editor opened. A pending match has no recorded time. */
  expectedRecordedAt?: string | null;
  matchId: string;
  pairAScore: number;
  pairBScore: number;
  endedBy: MatchEndReason;
  reason?: string;
}

export interface SyncTimerOutcome {
  record: TournamentRecord;
  round: PersistedRound;
  warningTriggered: boolean;
  expiredTriggered: boolean;
}

export interface TournamentBackupPayload {
  schemaVersion: '1.0.0';
  app: 'Domino Tournament Manager';
  exportedAt: string;
  tournaments: TournamentRecord[];
}

export interface BackupImportSummary {
  importedCount: number;
  updatedCount: number;
  totalAfter: number;
}

const backupPayloadSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  app: z.literal('Domino Tournament Manager'),
  exportedAt: z.string().min(1),
  tournaments: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      status: z.enum(['draft', 'ready', 'in_progress', 'completed', 'cancelled']),
      seed: z.string().min(1),
      config: z.record(z.unknown()),
      plannedRounds: z.number().int().min(1),
      currentRoundNumber: z.number().int().min(0),
      participants: z.array(z.record(z.unknown())),
      rounds: z.array(z.record(z.unknown())),
      createdAt: z.string().min(1),
      updatedAt: z.string().min(1)
    }).passthrough()
  )
});

function defaultGenerateId(prefix: string): string {
  const randomPart =
    typeof globalThis.crypto !== 'undefined' && 'randomUUID' in globalThis.crypto
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  return `${prefix}-${randomPart}`;
}

function normalizeNameKey(name: string): string {
  return name.trim().toLocaleLowerCase('es');
}

function renumberParticipants(participants: readonly Participant[]): Participant[] {
  return participants.map((p, index) => ({
    ...p,
    number: index + 1
  }));
}

function renumberFixedPairs(pairs: readonly FixedPair[]): FixedPair[] {
  return pairs.map((pair, index) => ({
    ...pair,
    number: index + 1
  }));
}

function areFixedPairsSyncedWithParticipants(
  participants: readonly Participant[],
  fixedPairs: readonly FixedPair[] | undefined
): boolean {
  if (!fixedPairs || fixedPairs.length === 0) return false;
  const active = participants.filter((p) => p.status === 'active');
  if (active.length === 0 || active.length % 2 !== 0) return false;
  if (fixedPairs.length * 2 !== active.length) return false;

  const activeIds = new Set(active.map((p) => p.id));
  const usedIds = new Set<string>();
  for (const pair of fixedPairs) {
    const [p1, p2] = pair.playerIds;
    if (!activeIds.has(p1) || !activeIds.has(p2) || p1 === p2) return false;
    if (usedIds.has(p1) || usedIds.has(p2)) return false;
    usedIds.add(p1);
    usedIds.add(p2);
  }
  return usedIds.size === active.length;
}

function toTimerState(round: PersistedRound, warningBeforeEndSeconds: number): RoundTimerState {
  return {
    durationSeconds: round.durationSeconds,
    warningBeforeEndSeconds,
    elapsedBeforeRunMs: round.elapsedBeforeRunMs,
    timerStartedAtUtcMs: round.timerStartedAtUtcMs,
    warningFiredAtUtcMs: round.warningFiredAtUtcMs,
    expiredFiredAtUtcMs: round.expiredFiredAtUtcMs
  };
}

function applyTimerState(round: PersistedRound, timer: RoundTimerState): PersistedRound {
  return {
    ...round,
    elapsedBeforeRunMs: timer.elapsedBeforeRunMs,
    timerStartedAtUtcMs: timer.timerStartedAtUtcMs,
    warningFiredAtUtcMs: timer.warningFiredAtUtcMs,
    expiredFiredAtUtcMs: timer.expiredFiredAtUtcMs
  };
}

function getRankingMode(record: TournamentRecord): RankingMode {
  if (record.ruleSnapshot) {
    return record.ruleSnapshot.parameters.rankingMode;
  }
  return record.config.format === 'rounds_all_play' ? 'equal_games' : 'unequal_games';
}

function toCompletedRounds(
  record: TournamentRecord,
  options?: { includePartialMatches?: boolean }
): CompletedRound[] {
  const includePartial = options?.includePartialMatches ?? false;

  return record.rounds
    .filter((r) => r.status === 'completed' || (includePartial && r.matches.some((m) => m.status === 'completed')))
    .map((r) => {
      const completedMatches: RecordedMatch[] = r.matches
        .filter((m) => m.status === 'completed' && m.pairAScore !== null && m.pairBScore !== null && m.outcome !== null)
        .map((m) => ({
          matchId: m.id,
          roundNumber: r.roundNumber,
          tableNumber: m.tableNumber,
          pairA: m.pairA,
          pairB: m.pairB,
          ...(m.pairAId !== undefined ? { pairAId: m.pairAId } : {}),
          ...(m.pairBId !== undefined ? { pairBId: m.pairBId } : {}),
          status: 'completed',
          pairAScore: m.pairAScore!,
          pairBScore: m.pairBScore!,
          winnerPair: m.winnerPair,
          outcome: m.outcome!,
          endedBy: m.endedBy ?? 'target_score'
        }));

      return {
        roundNumber: r.roundNumber,
        phase: r.phase,
        stageName: r.stageName,
        ...(r.cycleNumber !== undefined ? { cycleNumber: r.cycleNumber } : {}),
        ...(r.turnNumber !== undefined ? { turnNumber: r.turnNumber } : {}),
        matches: completedMatches,
        byes: r.byes,
        ...(r.byePairIds !== undefined ? { byePairIds: r.byePairIds } : {}),
        eliminatedParticipantIds: r.eliminatedParticipantIds,
        metrics: r.metrics,
        explanations: r.explanations
      };
    });
}

export class TournamentService {
  private readonly repository: TournamentRepository;
  private readonly generateId: (prefix: string) => string;
  private readonly nowIso: () => string;
  private readonly nowUtcMs: () => number;
  private readonly advanceLocks = new Map<string, Promise<TournamentRecord>>();

  constructor(deps: TournamentServiceDependencies) {
    this.repository = deps.repository;
    this.generateId = deps.generateId ?? defaultGenerateId;
    this.nowIso = deps.nowIso ?? (() => new Date().toISOString());
    this.nowUtcMs = deps.nowUtcMs ?? (() => Date.now());
  }

  public async listTournaments(): Promise<TournamentRecord[]> {
    const items = await this.repository.list();
    return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async getTournament(id: string): Promise<TournamentRecord | null> {
    return this.repository.getById(id);
  }

  public subscribeExternalChanges(listener: () => void): () => void {
    return this.repository.subscribeExternalChanges?.(listener) ?? (() => {});
  }

  public async createDraft(
    name: string,
    options?: {
      modality?: TournamentModality;
      pairFormationMode?: PairFormationMode;
    }
  ): Promise<TournamentRecord> {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      throw new DomainValidationError('El nombre del torneo no puede estar vacío.');
    }
    if (trimmed.length > 80) {
      throw new DomainValidationError('El nombre del torneo no puede superar los 80 caracteres.');
    }

    const normalizedName = trimmed.toLocaleLowerCase();
    const existing = await this.repository.list();
    const hasDuplicateActiveOrDraft = existing.some(
      (item) =>
        (item.status === 'draft' || item.status === 'ready' || item.status === 'in_progress') &&
        item.name.trim().toLocaleLowerCase() === normalizedName
    );
    if (hasDuplicateActiveOrDraft) {
      throw new DomainValidationError(
        'Ya existe un torneo activo o en borrador con ese nombre. Elige un nombre diferente.'
      );
    }

    const modality: TournamentModality = options?.modality ?? 'individual_rotating_pairs';
    const isFixedPairs = modality === 'fixed_pairs';
    const now = this.nowIso();

    const record: TournamentRecord = {
      id: this.generateId('trn'),
      name: trimmed,
      modality,
      ...(isFixedPairs
        ? {
            pairFormationMode: options?.pairFormationMode ?? 'manual',
            fixedPairsFormat: 'round_robin' as const,
            fixedPairs: [],
            scheduledRounds: [],
            fixedPairChampion: null
          }
        : {}),
      status: 'draft',
      seed: this.generateId('seed'),
      config: isFixedPairs
        ? {
            ...DEFAULT_TOURNAMENT_CONFIG,
            format: 'rounds_all_play',
            schedulingMode: 'fixed_schedule',
            finalTieBreaker: 'shared_title'
          }
        : { ...DEFAULT_TOURNAMENT_CONFIG },
      overrideRounds: null,
      plannedRounds: isFixedPairs ? 1 : 5,
      currentRoundNumber: 0,
      participants: [],
      plannedByesByRound: {},
      eliminationStages: null,
      ruleSnapshot: null,
      rounds: [],
      resultAuditLogs: [],
      finalChampion: null,
      createdAt: now,
      startedAt: null,
      completedAt: null,
      updatedAt: now
    };

    await this.repository.save(record);
    return record;
  }

  public async renameTournament(tournamentId: string, newName: string): Promise<TournamentRecord> {
    const record = await this.requireEditableDraft(tournamentId);
    const trimmed = newName.trim();
    if (trimmed.length === 0) {
      throw new DomainValidationError('El nombre del torneo no puede estar vacío.');
    }

    const updated: TournamentRecord = {
      ...record,
      name: trimmed,
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async addParticipant(
    tournamentId: string,
    displayName: string
  ): Promise<TournamentRecord> {
    const record = await this.requireEditableDraft(tournamentId);
    const trimmed = displayName.trim();
    if (trimmed.length === 0) {
      throw new DomainValidationError('El nombre del participante no puede estar vacío.');
    }

    const key = normalizeNameKey(trimmed);
    const exists = record.participants.some((p) => normalizeNameKey(p.displayName) === key);
    if (exists) {
      throw new DomainValidationError(`Participante duplicado: "${trimmed}" ya está registrado.`);
    }

    const participant: Participant = {
      id: this.generateId('par'),
      playerId: this.generateId('ply'),
      number: record.participants.length + 1,
      displayName: trimmed,
      status: 'active',
      withdrawnAfterRound: null,
      eliminatedAfterRound: null
    };

    const updated: TournamentRecord = {
      ...record,
      participants: [...record.participants, participant],
      ...(getTournamentModality(record) === 'fixed_pairs' ? { fixedPairs: [] } : {}),
      updatedAt: this.nowIso()
    };

    await this.repository.save(updated);
    return updated;
  }

  public async addParticipantsBulk(
    tournamentId: string,
    rawLines: string
  ): Promise<TournamentRecord> {
    const record = await this.requireEditableDraft(tournamentId);
    const existingKeys = new Set(record.participants.map((p) => normalizeNameKey(p.displayName)));
    const nextList = [...record.participants];

    for (const rawLine of rawLines.split(/\r?\n/)) {
      const cleaned = rawLine.trim();
      if (cleaned.length === 0) continue;
      const key = normalizeNameKey(cleaned);
      if (existingKeys.has(key)) continue;

      existingKeys.add(key);
      nextList.push({
        id: this.generateId('par'),
        playerId: this.generateId('ply'),
        number: nextList.length + 1,
        displayName: cleaned,
        status: 'active',
        withdrawnAfterRound: null,
        eliminatedAfterRound: null
      });
    }

    const updated: TournamentRecord = {
      ...record,
      participants: renumberParticipants(nextList),
      ...(getTournamentModality(record) === 'fixed_pairs' ? { fixedPairs: [] } : {}),
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async updateParticipantName(
    tournamentId: string,
    participantId: string,
    newName: string
  ): Promise<TournamentRecord> {
    const record = await this.requireEditableDraft(tournamentId);
    const trimmed = newName.trim();
    if (trimmed.length === 0) {
      throw new DomainValidationError('El nombre del participante no puede estar vacío.');
    }

    const key = normalizeNameKey(trimmed);
    const duplicate = record.participants.some(
      (p) => p.id !== participantId && normalizeNameKey(p.displayName) === key
    );
    if (duplicate) {
      throw new DomainValidationError(`Ya existe otro participante llamado "${trimmed}".`);
    }

    const nextParticipants = record.participants.map((p) =>
      p.id === participantId ? { ...p, displayName: trimmed } : p
    );
    const participantNameById = new Map(nextParticipants.map((p) => [p.id, p.displayName]));
    const nextFixedPairs =
      getTournamentModality(record) === 'fixed_pairs' && record.fixedPairs
        ? record.fixedPairs.map((pair) => {
            if (!pair.playerIds.includes(participantId)) return pair;
            return {
              ...pair,
              displayName: formatFixedPairDisplayName(
                participantNameById.get(pair.playerIds[0]) ?? '',
                participantNameById.get(pair.playerIds[1]) ?? ''
              )
            };
          })
        : record.fixedPairs;

    const updated: TournamentRecord = {
      ...record,
      participants: nextParticipants,
      ...(nextFixedPairs !== undefined ? { fixedPairs: nextFixedPairs } : {}),
      updatedAt: this.nowIso()
    };

    await this.repository.save(updated);
    return updated;
  }

  public async removeParticipant(
    tournamentId: string,
    participantId: string
  ): Promise<TournamentRecord> {
    const record = await this.requireEditableDraft(tournamentId);
    const remaining = record.participants.filter((p) => p.id !== participantId);

    const updated: TournamentRecord = {
      ...record,
      participants: renumberParticipants(remaining),
      ...(getTournamentModality(record) === 'fixed_pairs'
        ? {
            fixedPairs: [],
            ...(Math.floor(remaining.filter((p) => p.status === 'active').length / 2) < 4
              ? { fixedPairsFormat: 'round_robin' as const, overrideRounds: null }
              : {})
          }
        : {}),
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  // =========================================================================
  // Modalidad Por Parejas Fijas — Inscripción y Sorteo (Borrador)
  // =========================================================================

  public async setPairFormationMode(
    tournamentId: string,
    mode: PairFormationMode
  ): Promise<TournamentRecord> {
    const record = await this.requireFixedPairsDraft(tournamentId);
    if (record.pairFormationMode === mode) {
      return record;
    }

    const nextFixedPairs = mode === 'random_draw' ? [] : record.fixedPairs ?? [];
    const updated: TournamentRecord = {
      ...record,
      pairFormationMode: mode,
      fixedPairs: nextFixedPairs,
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async addFixedPair(
    tournamentId: string,
    player1Name: string,
    player2Name: string
  ): Promise<TournamentRecord> {
    const record = await this.requireFixedPairsDraft(tournamentId);
    const p1Trimmed = player1Name.trim();
    const p2Trimmed = player2Name.trim();
    if (!p1Trimmed || !p2Trimmed) {
      throw new DomainValidationError('Debes ingresar los nombres de ambos integrantes de la pareja.');
    }

    const k1 = normalizeNameKey(p1Trimmed);
    const k2 = normalizeNameKey(p2Trimmed);
    if (k1 === k2) {
      throw new DomainValidationError('Una pareja no puede tener el mismo jugador dos veces.');
    }

    const existingKeys = new Set(record.participants.map((p) => normalizeNameKey(p.displayName)));
    if (existingKeys.has(k1)) {
      throw new DomainValidationError(`El jugador "${p1Trimmed}" ya forma parte de otra pareja.`);
    }
    if (existingKeys.has(k2)) {
      throw new DomainValidationError(`El jugador "${p2Trimmed}" ya forma parte de otra pareja.`);
    }

    const player1: Participant = {
      id: this.generateId('par'),
      playerId: this.generateId('ply'),
      number: record.participants.length + 1,
      displayName: p1Trimmed,
      status: 'active',
      withdrawnAfterRound: null,
      eliminatedAfterRound: null
    };
    const player2: Participant = {
      id: this.generateId('par'),
      playerId: this.generateId('ply'),
      number: record.participants.length + 2,
      displayName: p2Trimmed,
      status: 'active',
      withdrawnAfterRound: null,
      eliminatedAfterRound: null
    };

    const currentPairs = record.fixedPairs ?? [];
    const newPair: FixedPair = {
      id: this.generateId('pair'),
      number: currentPairs.length + 1,
      playerIds: [player1.id, player2.id],
      displayName: formatFixedPairDisplayName(p1Trimmed, p2Trimmed),
      status: 'active'
    };

    const updated: TournamentRecord = {
      ...record,
      pairFormationMode: 'manual',
      participants: renumberParticipants([...record.participants, player1, player2]),
      fixedPairs: renumberFixedPairs([...currentPairs, newPair]),
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async addFixedPairsBulk(
    tournamentId: string,
    rawLines: string
  ): Promise<TournamentRecord> {
    const record = await this.requireFixedPairsDraft(tournamentId);
    const parsedPairs = parseFixedPairsBulkInput(rawLines);
    const existingKeys = new Set(record.participants.map((p) => normalizeNameKey(p.displayName)));
    const nextParticipants = [...record.participants];
    const nextPairs = [...(record.fixedPairs ?? [])];

    for (const [p1Name, p2Name] of parsedPairs) {
      const k1 = normalizeNameKey(p1Name);
      const k2 = normalizeNameKey(p2Name);
      if (existingKeys.has(k1)) {
        throw new DomainValidationError(`El jugador "${p1Name}" ya está inscrito en el torneo.`);
      }
      if (existingKeys.has(k2)) {
        throw new DomainValidationError(`El jugador "${p2Name}" ya está inscrito en el torneo.`);
      }
      existingKeys.add(k1);
      existingKeys.add(k2);

      const player1: Participant = {
        id: this.generateId('par'),
        playerId: this.generateId('ply'),
        number: nextParticipants.length + 1,
        displayName: p1Name,
        status: 'active',
        withdrawnAfterRound: null,
        eliminatedAfterRound: null
      };
      const player2: Participant = {
        id: this.generateId('par'),
        playerId: this.generateId('ply'),
        number: nextParticipants.length + 2,
        displayName: p2Name,
        status: 'active',
        withdrawnAfterRound: null,
        eliminatedAfterRound: null
      };
      nextParticipants.push(player1, player2);

      nextPairs.push({
        id: this.generateId('pair'),
        number: nextPairs.length + 1,
        playerIds: [player1.id, player2.id],
        displayName: formatFixedPairDisplayName(p1Name, p2Name),
        status: 'active'
      });
    }

    const updated: TournamentRecord = {
      ...record,
      pairFormationMode: 'manual',
      participants: renumberParticipants(nextParticipants),
      fixedPairs: renumberFixedPairs(nextPairs),
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async updateFixedPair(
    tournamentId: string,
    pairId: string,
    player1Name: string,
    player2Name: string
  ): Promise<TournamentRecord> {
    const record = await this.requireFixedPairsDraft(tournamentId);
    const targetPair = (record.fixedPairs ?? []).find((p) => p.id === pairId);
    if (!targetPair) {
      throw new DomainValidationError(`No se encontró la pareja con ID "${pairId}".`);
    }

    const p1Trimmed = player1Name.trim();
    const p2Trimmed = player2Name.trim();
    if (!p1Trimmed || !p2Trimmed) {
      throw new DomainValidationError('Debes ingresar los nombres de ambos integrantes de la pareja.');
    }

    const k1 = normalizeNameKey(p1Trimmed);
    const k2 = normalizeNameKey(p2Trimmed);
    if (k1 === k2) {
      throw new DomainValidationError('Una pareja no puede tener el mismo jugador dos veces.');
    }

    const ownIds = new Set(targetPair.playerIds);
    const duplicate = record.participants.some(
      (p) => !ownIds.has(p.id) && (normalizeNameKey(p.displayName) === k1 || normalizeNameKey(p.displayName) === k2)
    );
    if (duplicate) {
      throw new DomainValidationError(
        `Uno de los nombres ("${p1Trimmed}" o "${p2Trimmed}") ya pertenece a otra pareja.`
      );
    }

    const [id1, id2] = targetPair.playerIds;
    const nextParticipants = record.participants.map((p) => {
      if (p.id === id1) return { ...p, displayName: p1Trimmed };
      if (p.id === id2) return { ...p, displayName: p2Trimmed };
      return p;
    });

    const nextPairs = (record.fixedPairs ?? []).map((pair) =>
      pair.id === pairId
        ? { ...pair, displayName: formatFixedPairDisplayName(p1Trimmed, p2Trimmed) }
        : pair
    );

    const updated: TournamentRecord = {
      ...record,
      participants: nextParticipants,
      fixedPairs: nextPairs,
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async removeFixedPair(
    tournamentId: string,
    pairId: string
  ): Promise<TournamentRecord> {
    const record = await this.requireFixedPairsDraft(tournamentId);
    const targetPair = (record.fixedPairs ?? []).find((p) => p.id === pairId);
    if (!targetPair) {
      throw new DomainValidationError(`No se encontró la pareja con ID "${pairId}".`);
    }

    const removeSet = new Set(targetPair.playerIds);
    const remainingParticipants = renumberParticipants(
      record.participants.filter((p) => !removeSet.has(p.id))
    );
    const remainingPairs = renumberFixedPairs(
      (record.fixedPairs ?? []).filter((pair) => pair.id !== pairId)
    );

    const updated: TournamentRecord = {
      ...record,
      participants: remainingParticipants,
      fixedPairs: remainingPairs,
      ...(remainingPairs.length < 4 && record.fixedPairsFormat === 'swiss'
        ? { fixedPairsFormat: 'round_robin' as const, overrideRounds: null }
        : {}),
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async generateRandomFixedPairs(
    tournamentId: string,
    options?: { regenerateSeed?: boolean }
  ): Promise<TournamentRecord> {
    const record = await this.requireFixedPairsDraft(tournamentId);
    let seedToUse = record.seed;
    if (options?.regenerateSeed) {
      seedToUse = this.generateId('seed');
      if (seedToUse === record.seed) {
        seedToUse = `${seedToUse}-r`;
      }
    }

    const drawnPairs = drawRandomFixedPairs({
      participants: record.participants,
      seed: seedToUse
    });

    const updated: TournamentRecord = {
      ...record,
      seed: seedToUse,
      pairFormationMode: 'random_draw',
      fixedPairs: drawnPairs,
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async setFixedPairsFormat(
    tournamentId: string,
    format: FixedPairsFormat
  ): Promise<TournamentRecord> {
    const record = await this.requireFixedPairsDraft(tournamentId);
    if (format === 'single_elimination') {
      throw new DomainValidationError(
        'La eliminación directa para parejas fijas aún no está disponible.'
      );
    }

    const activePairCount =
      (record.fixedPairs?.length ?? 0) > 0
        ? (record.fixedPairs ?? []).filter((p) => p.status === 'active').length
        : Math.floor(record.participants.filter((p) => p.status === 'active').length / 2);

    if (format === 'swiss' && activePairCount < 4) {
      throw new DomainValidationError(
        `El sistema suizo requiere al menos 4 parejas fijas activas (actuales: ${activePairCount}).`
      );
    }

    const updated: TournamentRecord = {
      ...record,
      fixedPairsFormat: format,
      overrideRounds: null,
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async updateConfig(
    tournamentId: string,
    patch: Partial<TournamentConfig>,
    overrideRounds?: number | null
  ): Promise<TournamentRecord> {
    const record = await this.requireEditableDraft(tournamentId);
    const mergedConfig = validateTournamentConfig({
      ...record.config,
      ...patch
    });

    if (
      getTournamentModality(record) === 'fixed_pairs' &&
      record.fixedPairsFormat === 'swiss' &&
      overrideRounds !== undefined &&
      overrideRounds !== null
    ) {
      const pairCount =
        (record.fixedPairs?.length ?? 0) > 0
          ? (record.fixedPairs ?? []).filter((p) => p.status === 'active').length
          : Math.floor(record.participants.filter((p) => p.status === 'active').length / 2);
      const swissRange = getSwissRoundsPlan(Math.max(4, pairCount));
      if (
        !Number.isInteger(overrideRounds) ||
        overrideRounds < swissRange.minRounds ||
        overrideRounds > swissRange.maxRounds
      ) {
        throw new DomainValidationError(
          `Cantidad de jornadas suizas inválida (${overrideRounds}). Permitido para ${pairCount} parejas: ${swissRange.minRounds}–${swissRange.maxRounds}.`
        );
      }
    }

    if (
      getTournamentModality(record) === 'individual_rotating_pairs' &&
      mergedConfig.format === 'individual_swiss' &&
      overrideRounds !== undefined &&
      overrideRounds !== null
    ) {
      const activeCount = record.participants.filter((p) => p.status === 'active').length;
      const swissRange = getIndividualSwissRoundsPlan(Math.max(4, activeCount));
      if (
        !Number.isInteger(overrideRounds) ||
        overrideRounds < swissRange.minRounds ||
        overrideRounds > swissRange.maxRounds
      ) {
        throw new DomainValidationError(
          `Cantidad de jornadas suizas inválida (${overrideRounds}). Permitido para ${activeCount} jugadores: ${swissRange.minRounds}–${swissRange.maxRounds}.`
        );
      }
    }

    const updated: TournamentRecord = {
      ...record,
      config: mergedConfig,
      overrideRounds: overrideRounds === undefined ? record.overrideRounds : overrideRounds,
      updatedAt: this.nowIso()
    };

    await this.repository.save(updated);
    return updated;
  }

  public async regenerateSeed(tournamentId: string): Promise<TournamentRecord> {
    const record = await this.requireEditableDraft(tournamentId);
    let nextSeed = this.generateId('seed');
    if (nextSeed === record.seed) {
      nextSeed = `${nextSeed}-r`;
    }

    let nextFixedPairs = record.fixedPairs;
    if (
      getTournamentModality(record) === 'fixed_pairs' &&
      record.pairFormationMode === 'random_draw'
    ) {
      const activeCount = record.participants.filter((p) => p.status === 'active').length;
      if (activeCount >= 4 && activeCount % 2 === 0) {
        nextFixedPairs = drawRandomFixedPairs({
          participants: record.participants,
          seed: nextSeed
        });
      }
    }

    const updated: TournamentRecord = {
      ...record,
      seed: nextSeed,
      ...(nextFixedPairs !== undefined ? { fixedPairs: nextFixedPairs } : {}),
      updatedAt: this.nowIso()
    };
    await this.repository.save(updated);
    return updated;
  }

  public async previewTournament(
    tournamentId: string,
    options?: { strictRequestedFormat?: boolean }
  ): Promise<TournamentPlan> {
    const record = await this.requireTournament(tournamentId);

    if (getTournamentModality(record) === 'fixed_pairs') {
      const pairFormationMode: PairFormationMode = record.pairFormationMode ?? 'manual';
      let pairs = record.fixedPairs ?? [];

      if (
        pairFormationMode === 'random_draw' &&
        !areFixedPairsSyncedWithParticipants(record.participants, pairs)
      ) {
        pairs = drawRandomFixedPairs({
          participants: record.participants,
          seed: record.seed
        });
        if (record.status === 'draft' || record.status === 'ready') {
          await this.repository.save({
            ...record,
            fixedPairs: pairs,
            updatedAt: this.nowIso()
          });
        }
      }

      const requestedFixedFormat: FixedPairsFormat =
        record.fixedPairsFormat === 'swiss' && pairs.length >= 4 ? 'swiss' : 'round_robin';

      if (requestedFixedFormat === 'round_robin' && pairs.length < 2) {
        throw new DomainValidationError(
          `Se requieren al menos 2 parejas fijas para generar el calendario todos contra todos (actuales: ${pairs.length}).`
        );
      }

      return planFixedPairsTournament({
        pairs,
        pairFormationMode,
        fixedPairsFormat: requestedFixedFormat,
        overrideRounds: record.overrideRounds,
        participants: record.participants,
        config: record.config,
        seed: record.seed
      });
    }

    const activeCount = record.participants.filter((p) => p.status === 'active').length;

    if (activeCount < 4) {
      throw new DomainValidationError(
        `Se requieren al menos 4 participantes para generar la previsualización (actuales: ${activeCount}).`
      );
    }

    const effectiveConfig = this.resolveEffectiveConfig(
      record.config,
      activeCount,
      options?.strictRequestedFormat ?? false
    );

    const overrideRounds =
      (effectiveConfig.format === 'rounds_all_play' ||
        effectiveConfig.format === 'individual_swiss') &&
      record.overrideRounds !== null
        ? record.overrideRounds
        : undefined;

    return planTournament({
      participants: record.participants,
      config: effectiveConfig,
      seed: record.seed,
      ...(overrideRounds !== undefined ? { overrideRounds } : {})
    });
  }

  public async confirmAndStartTournament(tournamentId: string): Promise<TournamentRecord> {
    await this.requireEditableDraft(tournamentId);
    const plan = await this.previewTournament(tournamentId);
    const latestRecord = await this.requireEditableDraft(tournamentId);
    const now = this.nowIso();

    if (getTournamentModality(latestRecord) === 'fixed_pairs') {
      const schedule = plan.fixedPairsSchedule ?? [];
      if (schedule.length === 0 || !plan.fixedPairs) {
        throw new DomainValidationError('No se pudo generar un calendario válido de parejas fijas.');
      }

      const firstRoundGen = schedule[0]!;
      const firstRound = this.buildPersistedRound({
        roundNumber: 1,
        phase: firstRoundGen.phase ?? 'regular',
        stageName: firstRoundGen.stageName ?? 'Jornada 1',
        ...(firstRoundGen.cycleNumber !== undefined ? { cycleNumber: firstRoundGen.cycleNumber } : {}),
        ...(firstRoundGen.turnNumber !== undefined ? { turnNumber: firstRoundGen.turnNumber } : {}),
        durationSeconds: plan.config.roundDurationSeconds,
        matches: firstRoundGen.matches,
        byes: firstRoundGen.byes,
        ...(firstRoundGen.byePairIds !== undefined ? { byePairIds: firstRoundGen.byePairIds } : {}),
        metrics: firstRoundGen.metrics,
        explanations: firstRoundGen.explanations
      });

      const started: TournamentRecord = {
        ...latestRecord,
        modality: 'fixed_pairs',
        pairFormationMode: plan.pairFormationMode ?? latestRecord.pairFormationMode ?? 'manual',
        fixedPairsFormat: plan.fixedPairsFormat ?? latestRecord.fixedPairsFormat ?? 'round_robin',
        fixedPairs: plan.fixedPairs,
        scheduledRounds: schedule,
        fixedPairChampion: null,
        earlyTermination: null,
        status: 'in_progress',
        config: plan.config,
        plannedRounds: plan.selectedRounds,
        currentRoundNumber: 1,
        plannedByesByRound: plan.plannedByesByRound,
        eliminationStages: null,
        ruleSnapshot: plan.rulesDocument,
        rounds: [firstRound],
        resultAuditLogs: [],
        finalChampion: null,
        startedAt: now,
        updatedAt: now
      };

      await this.repository.save(started);
      return started;
    }

    const firstRound = this.buildPersistedRound({
      roundNumber: 1,
      phase: plan.firstRoundPreview.phase ?? 'regular',
      stageName:
        plan.firstRoundPreview.stageName ??
        (plan.format === 'individual_swiss' ? 'Jornada 1' : 'Ronda 1'),
      ...(plan.firstRoundPreview.cycleNumber !== undefined
        ? { cycleNumber: plan.firstRoundPreview.cycleNumber }
        : {}),
      ...(plan.firstRoundPreview.turnNumber !== undefined
        ? { turnNumber: plan.firstRoundPreview.turnNumber }
        : {}),
      durationSeconds: plan.config.roundDurationSeconds,
      matches: plan.firstRoundPreview.matches,
      byes: plan.firstRoundPreview.byes,
      metrics: plan.firstRoundPreview.metrics,
      explanations: plan.firstRoundPreview.explanations
    });

    const started: TournamentRecord = {
      ...latestRecord,
      status: 'in_progress',
      config: plan.config,
      ...(plan.format === 'individual_swiss'
        ? {
            scheduledRounds: plan.scheduledRounds ?? [plan.firstRoundPreview],
            earlyTermination: null
          }
        : {}),
      plannedRounds: plan.selectedRounds,
      currentRoundNumber: 1,
      plannedByesByRound: plan.plannedByesByRound,
      eliminationStages: plan.eliminationStages,
      ruleSnapshot: plan.rulesDocument,
      rounds: [firstRound],
      resultAuditLogs: [],
      finalChampion: null,
      startedAt: now,
      updatedAt: now
    };

    await this.repository.save(started);
    return started;
  }

  public async deleteDraft(tournamentId: string): Promise<void> {
    const record = await this.requireTournament(tournamentId);
    if (record.status !== 'draft' && record.status !== 'ready') {
      throw new InvalidTournamentStateError(
        'Solo se pueden eliminar torneos en estado borrador.'
      );
    }
    await this.repository.delete(tournamentId);
  }

  public async deleteTournament(tournamentId: string): Promise<void> {
    await this.requireTournament(tournamentId);
    await this.repository.delete(tournamentId);
  }

  public async exportBackupPayload(): Promise<TournamentBackupPayload> {
    const tournaments = await this.listTournaments();
    return {
      schemaVersion: '1.0.0',
      app: 'Domino Tournament Manager',
      exportedAt: this.nowIso(),
      tournaments
    };
  }

  public async importBackupPayload(rawJson: string): Promise<BackupImportSummary> {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawJson);
    } catch {
      throw new DomainValidationError(
        'El archivo de respaldo contiene un JSON inválido.'
      );
    }

    const validated = backupPayloadSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new DomainValidationError(
        'El formato del archivo de respaldo es inválido o no pertenece a Domino Tournament Manager.'
      );
    }

    const existingList = await this.repository.list();
    const existingIds = new Set(existingList.map((t) => t.id));

    let importedCount = 0;
    let updatedCount = 0;

    for (const rawRecord of validated.data.tournaments) {
      const normalized = {
        ...(rawRecord as unknown as TournamentRecord),
        resultAuditLogs: Array.isArray((rawRecord as Record<string, unknown>).resultAuditLogs)
          ? ((rawRecord as unknown as TournamentRecord).resultAuditLogs ?? [])
          : [],
        finalChampion:
          ((rawRecord as Record<string, unknown>).finalChampion as TournamentRecord['finalChampion']) ??
          null
      };

      await this.repository.save(normalized);
      if (existingIds.has(normalized.id)) {
        updatedCount += 1;
      } else {
        existingIds.add(normalized.id);
        importedCount += 1;
      }
    }

    const afterList = await this.repository.list();
    return {
      importedCount,
      updatedCount,
      totalAfter: afterList.length
    };
  }

  // =========================================================================
  // Fase 3 — Cronómetro persistente, resultados, avance, sustitutos y tabla
  // =========================================================================

  public async startRoundTimer(tournamentId: string): Promise<TournamentRecord> {
    const record = await this.requireActiveTournament(tournamentId);
    const round = this.requireCurrentRound(record);

    if (round.status === 'completed' || round.status === 'time_expired') {
      throw new InvalidTournamentStateError(
        'El cronómetro no puede iniciarse cuando la ronda ya finalizó o expiró su tiempo.'
      );
    }

    const nowUtc = this.nowUtcMs();
    const timer = startOrResumeRoundTimer(
      toTimerState(round, record.config.warningBeforeEndSeconds),
      nowUtc
    );

    const updatedRound: PersistedRound = {
      ...applyTimerState(round, timer),
      status: 'in_progress',
      startedAt: round.startedAt ?? this.nowIso()
    };

    return this.saveUpdatedRound(record, updatedRound);
  }

  public async pauseRoundTimer(tournamentId: string): Promise<TournamentRecord> {
    const record = await this.requireActiveTournament(tournamentId);
    const round = this.requireCurrentRound(record);

    if (round.timerStartedAtUtcMs === null) {
      return record;
    }

    const nowUtc = this.nowUtcMs();
    const timer = pauseTimerState(
      toTimerState(round, record.config.warningBeforeEndSeconds),
      nowUtc
    );

    const updatedRound: PersistedRound = {
      ...applyTimerState(round, timer),
      status: round.matches.some((m) => m.status === 'completed') ? 'recording_results' : 'paused'
    };

    return this.saveUpdatedRound(record, updatedRound);
  }

  public async syncRoundTimer(tournamentId: string): Promise<SyncTimerOutcome> {
    const record = await this.requireActiveTournament(tournamentId);
    const round = this.requireCurrentRound(record);

    const nowUtc = this.nowUtcMs();
    let timer = toTimerState(round, record.config.warningBeforeEndSeconds);
    const snap = computeTimerSnapshot(timer, nowUtc);

    let warningTriggered = false;
    let expiredTriggered = false;
    let nextStatus = round.status;

    if (snap.shouldFireExpired) {
      timer = markExpiredFired(timer, nowUtc);
      expiredTriggered = true;
      if (nextStatus !== 'completed' && nextStatus !== 'recording_results') {
        nextStatus = 'time_expired';
      }
    } else if (snap.shouldFireWarning) {
      timer = markWarningFired(timer, nowUtc);
      warningTriggered = true;
    }

    if (!warningTriggered && !expiredTriggered) {
      return { record, round, warningTriggered: false, expiredTriggered: false };
    }

    const updatedRound: PersistedRound = {
      ...applyTimerState(round, timer),
      status: nextStatus
    };
    const saved = await this.saveUpdatedRound(record, updatedRound);
    const savedRound = this.requireCurrentRound(saved);
    return {
      record: saved,
      round: savedRound,
      warningTriggered,
      expiredTriggered
    };
  }

  public async expireRoundTimerNow(tournamentId: string): Promise<TournamentRecord> {
    const record = await this.requireActiveTournament(tournamentId);
    const round = this.requireCurrentRound(record);

    if (round.status === 'completed') {
      throw new InvalidTournamentStateError('La ronda ya fue cerrada.');
    }

    const nowUtc = this.nowUtcMs();
    const timer = forceExpireRoundTimer(
      toTimerState(round, record.config.warningBeforeEndSeconds),
      nowUtc
    );

    const updatedRound: PersistedRound = {
      ...applyTimerState(round, timer),
      status: 'time_expired'
    };

    return this.saveUpdatedRound(record, updatedRound);
  }

  public async recordMatchResult(
    tournamentId: string,
    input: RecordMatchResultInput
  ): Promise<TournamentRecord> {
    const record = await this.requireActiveTournament(tournamentId);
    return this.saveMatchResult(record, input, true);
  }

  private async saveMatchResult(
    record: TournamentRecord,
    input: RecordMatchResultInput,
    canRetry: boolean
  ): Promise<TournamentRecord> {
    const currentRound = this.requireCurrentRound(record);

    let round: PersistedRound = currentRound;
    let targetMatch = round.matches.find((m) => m.id === input.matchId);
    const isFixedSwiss =
      getTournamentModality(record) === 'fixed_pairs' && record.fixedPairsFormat === 'swiss';
    const isIndividualSwiss =
      getTournamentModality(record) === 'individual_rotating_pairs' &&
      record.config.format === 'individual_swiss';
    const isProgressiveSwiss = isFixedSwiss || isIndividualSwiss;

    if (!targetMatch) {
      const otherRound = record.rounds.find((r) => r.matches.some((m) => m.id === input.matchId));
      if (!otherRound) {
        throw new DomainValidationError(
          `No se encontró la mesa "${input.matchId}" en la ronda actual.`
        );
      }
      if (!isProgressiveSwiss) {
        throw new DomainValidationError(
          `No se encontró la mesa "${input.matchId}" en la ronda actual.`
        );
      }
      const currentCycle = currentRound.cycleNumber ?? currentRound.roundNumber;
      const otherCycle = otherRound.cycleNumber ?? otherRound.roundNumber;
      if (otherCycle !== currentCycle) {
        throw new InvalidTournamentStateError(
          'No se puede corregir una jornada suiza anterior una vez que la siguiente jornada ya fue generada.'
        );
      }
      round = otherRound;
      targetMatch = otherRound.matches.find((m) => m.id === input.matchId);
      if (!targetMatch) {
        throw new DomainValidationError(
          `No se encontró la mesa "${input.matchId}" en la ronda actual.`
        );
      }
    }

    if (input.expectedRecordedAt !== undefined && input.expectedRecordedAt !== targetMatch.recordedAt) {
      throw new InvalidTournamentStateError(
        'El marcador de esta mesa cambió. Vuelve a abrir la mesa para revisar el resultado guardado.'
      );
    }

    const wasCompleted = targetMatch.status === 'completed';
    const trimmedReason = input.reason?.trim() ?? '';
    if (wasCompleted && trimmedReason.length === 0) {
      throw new DomainValidationError(
        'Para corregir un resultado ya confirmado debes indicar un motivo administrativo.'
      );
    }

    const validation = validateMatchScore({
      pairAScore: input.pairAScore,
      pairBScore: input.pairBScore,
      targetScore: record.config.targetScore,
      endedBy: input.endedBy
    });

    if (!validation.valid || validation.outcome === null) {
      throw new DomainValidationError(validation.errors.join(' '));
    }

    const nowIso = this.nextRevision(record);
    const updatedMatches: PersistedMatch[] = round.matches.map((m) =>
      m.id === targetMatch.id
        ? {
            ...m,
            status: 'completed',
            pairAScore: input.pairAScore,
            pairBScore: input.pairBScore,
            winnerPair: validation.winnerPair,
            outcome: validation.outcome,
            endedBy: input.endedBy,
            recordedAt: nowIso
          }
        : m
    );

    const allCompleted = updatedMatches.every((m) => m.status === 'completed');
    let nextTimer = toTimerState(round, record.config.warningBeforeEndSeconds);
    if (allCompleted && nextTimer.timerStartedAtUtcMs !== null) {
      nextTimer = pauseTimerState(nextTimer, this.nowUtcMs());
    }

    const nextRoundStatus =
      round.status === 'completed'
        ? 'completed'
        : round.status === 'in_progress' && !allCompleted
          ? 'in_progress'
          : 'recording_results';

    const updatedRound: PersistedRound = {
      ...applyTimerState(round, nextTimer),
      status: nextRoundStatus,
      matches: updatedMatches
    };

    const auditEntry: ResultAuditLog = {
      id: this.generateId('aud'),
      roundNumber: round.roundNumber,
      matchId: targetMatch.id,
      tableNumber: targetMatch.tableNumber,
      action: wasCompleted ? 'corrected' : 'recorded',
      prevPairAScore: wasCompleted ? targetMatch.pairAScore : null,
      prevPairBScore: wasCompleted ? targetMatch.pairBScore : null,
      newPairAScore: input.pairAScore,
      newPairBScore: input.pairBScore,
      reason: trimmedReason.length > 0 ? trimmedReason : null,
      createdAt: nowIso
    };

    const updatedRecord: TournamentRecord = {
      ...record,
      rounds: record.rounds.map((r) => (r.id === updatedRound.id ? updatedRound : r)),
      resultAuditLogs: [...record.resultAuditLogs, auditEntry],
      updatedAt: nowIso
    };

    try {
      await this.repository.save(updatedRecord, { expectedUpdatedAt: record.updatedAt });
      return updatedRecord;
    } catch (error) {
      if (!canRetry || !(error instanceof Error) || error.name !== 'StorageConflictError') {
        throw error;
      }
      // Reapply the command once, never the stale snapshot. Revalidate the
      // editable round and the exact match version before rebuilding its audit.
      const latest = await this.requireActiveTournament(record.id);
      return this.saveMatchResult(latest, { ...input, expectedRecordedAt: targetMatch.recordedAt }, false);
    }
  }

  public async simulateCurrentRoundResults(tournamentId: string): Promise<TournamentRecord> {
    let record = await this.requireActiveTournament(tournamentId);
    const round = this.requireCurrentRound(record);
    const pendingMatches = round.matches.filter((m) => m.status === 'pending');

    for (const m of pendingMatches) {
      const rng = new SeededRng(`${record.seed}::ui-sim::R${round.roundNumber}::T${m.tableNumber}`);
      const pairAWins = rng.nextInt(2) === 0;
      const isTimeDraw = rng.nextInt(20) === 0; // 5% chance of draw on time
      const target = record.config.targetScore;

      let pairAScore: number;
      let pairBScore: number;
      let endedBy: MatchEndReason;

      if (isTimeDraw) {
        const tieScore = rng.nextIntRange(Math.floor(target * 0.45), target - 8);
        pairAScore = tieScore;
        pairBScore = tieScore;
        endedBy = 'time_expired';
      } else {
        const winnerScore = target + rng.nextIntRange(0, 34);
        const loserScore = rng.nextIntRange(22, Math.max(25, target - 5));
        pairAScore = pairAWins ? winnerScore : loserScore;
        pairBScore = pairAWins ? loserScore : winnerScore;
        endedBy = 'target_score';
      }

      record = await this.recordMatchResult(record.id, {
        matchId: m.id,
        pairAScore,
        pairBScore,
        endedBy
      });
    }

    return record;
  }

  public async completeRoundAndAdvance(
    tournamentId: string,
    options?: { expectedRoundNumber?: number }
  ): Promise<TournamentRecord> {
    const existingLock = this.advanceLocks.get(tournamentId) ?? Promise.resolve(undefined as unknown as TournamentRecord);
    const run = existingLock
      .catch(() => undefined)
      .then(() => this.executeCompleteRoundAndAdvance(tournamentId, options));

    this.advanceLocks.set(tournamentId, run);
    try {
      return await run;
    } finally {
      if (this.advanceLocks.get(tournamentId) === run) {
        this.advanceLocks.delete(tournamentId);
      }
    }
  }

  private async executeCompleteRoundAndAdvance(
    tournamentId: string,
    options?: { expectedRoundNumber?: number }
  ): Promise<TournamentRecord> {
    const record = await this.requireTournament(tournamentId);
    if (record.status === 'completed') {
      if (
        options?.expectedRoundNumber !== undefined &&
        options.expectedRoundNumber <= record.rounds.length
      ) {
        return record;
      }
      throw new InvalidTournamentStateError('Esta operación solo está disponible en un torneo en curso.');
    }
    if (record.status !== 'in_progress') {
      throw new InvalidTournamentStateError('Esta operación solo está disponible en un torneo en curso.');
    }

    if (
      options?.expectedRoundNumber !== undefined &&
      record.currentRoundNumber > options.expectedRoundNumber
    ) {
      return record;
    }

    const currentRound = this.requireCurrentRound(record);

    const pendingCount = currentRound.matches.filter((m) => m.status !== 'completed').length;
    if (pendingCount > 0) {
      throw new InvalidTournamentStateError(
        `No se puede cerrar la ronda: aún quedan ${pendingCount} mesas pendientes de resultado.`
      );
    }

    const nowIso = this.nextRevision(record);
    let timer = toTimerState(currentRound, record.config.warningBeforeEndSeconds);
    if (timer.timerStartedAtUtcMs !== null) {
      timer = pauseTimerState(timer, this.nowUtcMs());
    }

    const finalizedRound: PersistedRound = {
      ...applyTimerState(currentRound, timer),
      status: 'completed',
      completedAt: nowIso
    };

    const updatedRounds = record.rounds.map((r) =>
      r.id === finalizedRound.id ? finalizedRound : r
    );

    let nextParticipants = [...record.participants];
    let finalChampion = record.finalChampion;
    const rankingMode = getRankingMode(record);

    const tempRecordForStandings: TournamentRecord = {
      ...record,
      rounds: updatedRounds
    };
    const completedRoundsDomain = toCompletedRounds(tempRecordForStandings);
    const currentStage =
      record.config.format === 'qualifying_elimination' && record.eliminationStages
        ? record.eliminationStages[currentRound.roundNumber - 1] ?? null
        : null;

    if (currentStage !== null) {
      const completedRoundDomain = completedRoundsDomain.find(
        (r) => r.roundNumber === currentRound.roundNumber
      )!;

      const advancement = resolveStageAdvancement({
        stage: currentStage,
        completedRound: completedRoundDomain,
        allParticipants: nextParticipants,
        allCompletedRounds: completedRoundsDomain,
        rankingMode
      });

      finalizedRound.eliminatedParticipantIds = advancement.eliminatedIds;

      if (currentStage.phase === 'final' && completedRoundDomain.matches[0]) {
        finalChampion = resolveFinalChampion({
          finalMatch: completedRoundDomain.matches[0],
          allParticipants: nextParticipants,
          allCompletedRounds: completedRoundsDomain,
          rankingMode
        });
      } else if (advancement.eliminatedIds.length > 0) {
        const elimSet = new Set(advancement.eliminatedIds);
        nextParticipants = nextParticipants.map((p) =>
          elimSet.has(p.id)
            ? { ...p, status: 'eliminated', eliminatedAfterRound: currentRound.roundNumber }
            : p
        );
      }
    }

    const finalUpdatedRounds = updatedRounds.map((r) =>
      r.id === finalizedRound.id ? finalizedRound : r
    );

    const isLastRound =
      currentRound.roundNumber >= record.plannedRounds ||
      (currentStage !== null && currentStage.phase === 'final');

    if (getTournamentModality(record) === 'fixed_pairs') {
      const fixedFormat: FixedPairsFormat = record.fixedPairsFormat ?? 'round_robin';
      const scoringMode = fixedFormat === 'swiss' ? 'swiss' : 'round_robin';

      if (record.config.format === 'individual_swiss') {
      if (isLastRound) {
        const completedTournament: TournamentRecord = {
          ...record,
          status: 'completed',
          participants: nextParticipants,
          rounds: finalUpdatedRounds,
          finalChampion: null,
          completedAt: nowIso,
          updatedAt: nowIso
        };
        return this.saveRoundProgressionWithConflictRetry(
          completedTournament,
          record.updatedAt,
          currentRound.roundNumber
        );
      }

      const nextRoundNumber = currentRound.roundNumber + 1;
      let nextScheduledRounds = record.scheduledRounds ? [...record.scheduledRounds] : [];
      let nextScheduled: GeneratedRound | undefined = nextScheduledRounds[nextRoundNumber - 1];

      if (!nextScheduled) {
        const currentCycle = currentRound.cycleNumber ?? currentRound.roundNumber;
        const activeCount = nextParticipants.filter((p) => p.status === 'active').length;
        const totalLogicalRounds =
          record.ruleSnapshot?.parameters?.logicalRoundsCount ??
          record.overrideRounds ??
          getIndividualSwissRoundsPlan(Math.max(4, activeCount)).recommendedRounds;

        const cycleResult = generateIndividualSwissCycle({
          participants: nextParticipants,
          completedRounds: completedRoundsDomain,
          cycleNumber: currentCycle + 1,
          totalLogicalRounds,
          maxPhysicalTables: record.config.maxPhysicalTables,
          seed: record.seed,
          startingSequentialRoundNumber: nextRoundNumber
        });
        nextScheduledRounds = [...nextScheduledRounds, ...cycleResult.rounds];
        nextScheduled = cycleResult.rounds[0];
      }

      if (!nextScheduled) {
        throw new InvalidTournamentStateError(
          `No se encontró el turno programado #${nextRoundNumber} del sistema suizo individual.`
        );
      }

      const nextPersistedRound = this.buildPersistedRound({
        roundNumber: nextRoundNumber,
        phase: nextScheduled.phase ?? 'regular',
        stageName: nextScheduled.stageName ?? `Jornada ${nextRoundNumber}`,
        ...(nextScheduled.cycleNumber !== undefined ? { cycleNumber: nextScheduled.cycleNumber } : {}),
        ...(nextScheduled.turnNumber !== undefined ? { turnNumber: nextScheduled.turnNumber } : {}),
        durationSeconds: record.config.roundDurationSeconds,
        matches: nextScheduled.matches,
        byes: nextScheduled.byes,
        metrics: nextScheduled.metrics,
        explanations: nextScheduled.explanations
      });

      const advancedTournament: TournamentRecord = {
        ...record,
        currentRoundNumber: nextRoundNumber,
        scheduledRounds: nextScheduledRounds,
        participants: nextParticipants,
        rounds: [...finalUpdatedRounds, nextPersistedRound],
        updatedAt: nowIso
      };
      return this.saveRoundProgressionWithConflictRetry(
        advancedTournament,
        record.updatedAt,
        currentRound.roundNumber
      );
    }

    if (isLastRound) {
        const finalTeamStandings = calculateFixedPairStandings({
          pairs: record.fixedPairs ?? [],
          participants: nextParticipants,
          completedRounds: completedRoundsDomain,
          scoringMode
        });
        const fixedPairChampion: FixedPairChampionSummary | null = resolveFixedPairChampion(
          finalTeamStandings,
          record.config.finalTieBreaker
        );

        const completedTournament: TournamentRecord = {
          ...record,
          status: 'completed',
          participants: nextParticipants,
          rounds: finalUpdatedRounds,
          fixedPairChampion,
          finalChampion: null,
          completedAt: nowIso,
          updatedAt: nowIso
        };
        return this.saveRoundProgressionWithConflictRetry(
          completedTournament,
          record.updatedAt,
          currentRound.roundNumber
        );
      }

      const nextRoundNumber = currentRound.roundNumber + 1;
      let nextScheduledRounds = record.scheduledRounds ? [...record.scheduledRounds] : [];
      let nextScheduled: GeneratedRound | undefined = nextScheduledRounds[nextRoundNumber - 1];

      if (!nextScheduled) {
        if (fixedFormat === 'swiss') {
          const currentCycle = currentRound.cycleNumber ?? currentRound.roundNumber;
          const totalLogicalRounds =
            record.ruleSnapshot?.parameters?.logicalRoundsCount ??
            record.overrideRounds ??
            getSwissRoundsPlan((record.fixedPairs ?? []).length).recommendedRounds;

          const cycleResult = generateFixedPairsSwissCycle({
            pairs: record.fixedPairs ?? [],
            participants: nextParticipants,
            completedRounds: completedRoundsDomain,
            cycleNumber: currentCycle + 1,
            totalLogicalRounds,
            maxPhysicalTables: record.config.maxPhysicalTables,
            seed: record.seed,
            startingSequentialRoundNumber: nextRoundNumber
          });
          nextScheduledRounds = [...nextScheduledRounds, ...cycleResult.rounds];
          nextScheduled = cycleResult.rounds[0];
        } else {
          nextScheduled = generateFixedPairsRoundRobinSchedule({
            pairs: record.fixedPairs ?? [],
            maxPhysicalTables: record.config.maxPhysicalTables,
            seed: record.seed,
            roundDurationSeconds: record.config.roundDurationSeconds,
            transitionMinutesBetweenRounds: record.config.transitionMinutesBetweenRounds
          }).rounds[nextRoundNumber - 1];
        }
      }

      if (!nextScheduled) {
        throw new InvalidTournamentStateError(
          `No se encontró el turno programado #${nextRoundNumber} del calendario de parejas fijas.`
        );
      }

      const nextPersistedRound = this.buildPersistedRound({
        roundNumber: nextRoundNumber,
        phase: nextScheduled.phase ?? 'regular',
        stageName: nextScheduled.stageName ?? `Jornada ${nextRoundNumber}`,
        ...(nextScheduled.cycleNumber !== undefined ? { cycleNumber: nextScheduled.cycleNumber } : {}),
        ...(nextScheduled.turnNumber !== undefined ? { turnNumber: nextScheduled.turnNumber } : {}),
        durationSeconds: record.config.roundDurationSeconds,
        matches: nextScheduled.matches,
        byes: nextScheduled.byes,
        ...(nextScheduled.byePairIds !== undefined ? { byePairIds: nextScheduled.byePairIds } : {}),
        metrics: nextScheduled.metrics,
        explanations: nextScheduled.explanations
      });

      const advancedTournament: TournamentRecord = {
        ...record,
        currentRoundNumber: nextRoundNumber,
        scheduledRounds: nextScheduledRounds,
        participants: nextParticipants,
        rounds: [...finalUpdatedRounds, nextPersistedRound],
        updatedAt: nowIso
      };
      return this.saveRoundProgressionWithConflictRetry(
        advancedTournament,
        record.updatedAt,
        currentRound.roundNumber
      );
    }

    if (record.config.format === 'individual_swiss') {
      if (isLastRound) {
        const completedTournament: TournamentRecord = {
          ...record,
          status: 'completed',
          participants: nextParticipants,
          rounds: finalUpdatedRounds,
          finalChampion: null,
          completedAt: nowIso,
          updatedAt: nowIso
        };
        return this.saveRoundProgressionWithConflictRetry(
          completedTournament,
          record.updatedAt,
          currentRound.roundNumber
        );
      }

      const nextRoundNumber = currentRound.roundNumber + 1;
      let nextScheduledRounds = record.scheduledRounds ? [...record.scheduledRounds] : [];
      let nextScheduled: GeneratedRound | undefined = nextScheduledRounds[nextRoundNumber - 1];

      if (!nextScheduled) {
        const currentCycle = currentRound.cycleNumber ?? currentRound.roundNumber;
        const activeCount = nextParticipants.filter((p) => p.status === 'active').length;
        const totalLogicalRounds =
          record.ruleSnapshot?.parameters?.logicalRoundsCount ??
          record.overrideRounds ??
          getIndividualSwissRoundsPlan(Math.max(4, activeCount)).recommendedRounds;

        const cycleResult = generateIndividualSwissCycle({
          participants: nextParticipants,
          completedRounds: completedRoundsDomain,
          cycleNumber: currentCycle + 1,
          totalLogicalRounds,
          maxPhysicalTables: record.config.maxPhysicalTables,
          seed: record.seed,
          startingSequentialRoundNumber: nextRoundNumber
        });
        nextScheduledRounds = [...nextScheduledRounds, ...cycleResult.rounds];
        nextScheduled = cycleResult.rounds[0];
      }

      if (!nextScheduled) {
        throw new InvalidTournamentStateError(
          `No se encontró el turno programado #${nextRoundNumber} del sistema suizo individual.`
        );
      }

      const nextPersistedRound = this.buildPersistedRound({
        roundNumber: nextRoundNumber,
        phase: nextScheduled.phase ?? 'regular',
        stageName: nextScheduled.stageName ?? `Jornada ${nextRoundNumber}`,
        ...(nextScheduled.cycleNumber !== undefined ? { cycleNumber: nextScheduled.cycleNumber } : {}),
        ...(nextScheduled.turnNumber !== undefined ? { turnNumber: nextScheduled.turnNumber } : {}),
        durationSeconds: record.config.roundDurationSeconds,
        matches: nextScheduled.matches,
        byes: nextScheduled.byes,
        metrics: nextScheduled.metrics,
        explanations: nextScheduled.explanations
      });

      const advancedTournament: TournamentRecord = {
        ...record,
        currentRoundNumber: nextRoundNumber,
        scheduledRounds: nextScheduledRounds,
        participants: nextParticipants,
        rounds: [...finalUpdatedRounds, nextPersistedRound],
        updatedAt: nowIso
      };
      return this.saveRoundProgressionWithConflictRetry(
        advancedTournament,
        record.updatedAt,
        currentRound.roundNumber
      );
    }

    if (isLastRound) {
      const completedTournament: TournamentRecord = {
        ...record,
        status: 'completed',
        participants: nextParticipants,
        rounds: finalUpdatedRounds,
        finalChampion,
        completedAt: nowIso,
        updatedAt: nowIso
      };
      return this.saveRoundProgressionWithConflictRetry(
        completedTournament,
        record.updatedAt,
        currentRound.roundNumber
      );
    }

    // Generate next round dynamically using updated history, standings and active players
    const nextRoundNumber = currentRound.roundNumber + 1;
    const activeRemaining = nextParticipants.filter((p) => p.status === 'active');
    const updatedStandings = calculateStandings({
      participants: nextParticipants,
      completedRounds: completedRoundsDomain,
      rankingMode
    });

    let plannedByesForNext = record.plannedByesByRound[nextRoundNumber] ?? [];
    const activeSet = new Set(activeRemaining.map((p) => p.id));
    const expectedByes = activeRemaining.length % 4;
    if (
      record.config.format === 'qualifying_elimination' &&
      nextRoundNumber === 2 &&
      expectedByes > 0 &&
      record.config.maxPhysicalTables === null
    ) {
      plannedByesForNext = selectQualifyingRound2Byes({
        activeParticipants: activeRemaining,
        r1Standings: updatedStandings,
        r1ByeParticipantIds: finalizedRound.byes,
        byeCount: expectedByes,
        seed: record.seed
      });
    } else if (
      record.config.maxPhysicalTables === null &&
      (plannedByesForNext.length !== expectedByes ||
        plannedByesForNext.some((id) => !activeSet.has(id)))
    ) {
      const hist = buildTournamentHistory(nextParticipants, completedRoundsDomain);
      const replanned = replanRemainingByes({
        activeParticipants: activeRemaining,
        fromRound: nextRoundNumber,
        plannedRounds: record.plannedRounds,
        maxPhysicalTables: record.config.maxPhysicalTables,
        completedByesByPlayer: hist.byesByPlayer,
        lastByeRoundByPlayer: hist.lastByeRoundByPlayer,
        seed: record.seed
      });
      plannedByesForNext = replanned[nextRoundNumber] ?? [];
    }

    const updatedPlannedByesByRound: Record<number, string[]> = {
      ...record.plannedByesByRound,
      [nextRoundNumber]: plannedByesForNext
    };

    const nextStage =
      record.config.format === 'qualifying_elimination' && record.eliminationStages
        ? record.eliminationStages[nextRoundNumber - 1] ?? null
        : null;

    const generatedNext = generateRound({
      roundNumber: nextRoundNumber,
      activeParticipants: activeRemaining,
      plannedByes: plannedByesForNext,
      futurePlannedByesByRound: updatedPlannedByesByRound,
      history: buildTournamentHistory(nextParticipants, completedRoundsDomain),
      standings: updatedStandings,
      config: record.config,
      seed: record.seed
    });

    const nextPersistedRound = this.buildPersistedRound({
      roundNumber: nextRoundNumber,
      phase: nextStage?.phase ?? 'regular',
      stageName: nextStage?.stageName ?? `Ronda ${nextRoundNumber}`,
      durationSeconds: record.config.roundDurationSeconds,
      matches: generatedNext.matches,
      byes: generatedNext.byes,
      metrics: generatedNext.metrics,
      explanations: generatedNext.explanations
    });

    const advancedTournament: TournamentRecord = {
      ...record,
      currentRoundNumber: nextRoundNumber,
      participants: nextParticipants,
      plannedByesByRound: updatedPlannedByesByRound,
      rounds: [...finalUpdatedRounds, nextPersistedRound],
      updatedAt: nowIso
    };

    return this.saveRoundProgressionWithConflictRetry(
      advancedTournament,
      record.updatedAt,
      currentRound.roundNumber
    );
  }

  public async substituteActivePlayer(
    tournamentId: string,
    targetParticipantId: string,
    substituteDisplayName: string
  ): Promise<TournamentRecord> {
    const record = await this.requireActiveTournament(tournamentId);
    if (getTournamentModality(record) === 'fixed_pairs') {
      throw new InvalidTournamentStateError(
        'En torneos por parejas fijas los integrantes permanecen inalterables durante el campeonato.'
      );
    }
    const updatedParticipants = substituteParticipant({
      participants: record.participants,
      targetParticipantId,
      substituteDisplayName,
      substitutePlayerId: this.generateId('ply')
    });

    const updated: TournamentRecord = {
      ...record,
      participants: updatedParticipants,
      updatedAt: this.nextRevision(record)
    };

    await this.repository.save(updated, { expectedUpdatedAt: record.updatedAt });
    return updated;
  }

  public async withdrawActivePlayer(
    tournamentId: string,
    participantId: string
  ): Promise<TournamentRecord> {
    const record = await this.requireActiveTournament(tournamentId);
    if (getTournamentModality(record) === 'fixed_pairs') {
      throw new InvalidTournamentStateError(
        'No se admiten retiros individuales con recomposición automática en torneos por parejas fijas.'
      );
    }
    const currentRound = this.requireCurrentRound(record);
    const target = record.participants.find((p) => p.id === participantId);

    if (!target) {
      throw new DomainValidationError(`Participante "${participantId}" no encontrado.`);
    }
    if (target.status !== 'active') {
      throw new InvalidTournamentStateError(
        `El participante "${target.displayName}" no está activo.`
      );
    }

    const canRegenerateCurrentRound =
      currentRound.status === 'pending' &&
      currentRound.matches.every((m) => m.status === 'pending');

    const withdrawnAfterRound = canRegenerateCurrentRound
      ? currentRound.roundNumber - 1
      : currentRound.roundNumber;

    const nextParticipants: Participant[] = record.participants.map((p) =>
      p.id === participantId
        ? { ...p, status: 'withdrawn', withdrawnAfterRound }
        : p
    );

    const activeRemaining = nextParticipants.filter((p) => p.status === 'active');
    if (activeRemaining.length < 4) {
      throw new DomainValidationError(
        'No pueden quedar menos de 4 participantes activos en el torneo.'
      );
    }

    const completedDomain = toCompletedRounds({
      ...record,
      rounds: canRegenerateCurrentRound
        ? record.rounds.filter((r) => r.roundNumber < currentRound.roundNumber)
        : record.rounds
    });

    if (record.config.format === 'individual_swiss') {
      const updated: TournamentRecord = {
        ...record,
        participants: nextParticipants,
        updatedAt: this.nextRevision(record)
      };
      await this.repository.save(updated, { expectedUpdatedAt: record.updatedAt });
      return updated;
    }

    const history = buildTournamentHistory(nextParticipants, completedDomain);
    const replanFrom = canRegenerateCurrentRound
      ? currentRound.roundNumber
      : currentRound.roundNumber + 1;

    const replannedFutureByes =
      replanFrom <= record.plannedRounds
        ? replanRemainingByes({
            activeParticipants: activeRemaining,
            fromRound: replanFrom,
            plannedRounds: record.plannedRounds,
            maxPhysicalTables: record.config.maxPhysicalTables,
            completedByesByPlayer: history.byesByPlayer,
            lastByeRoundByPlayer: history.lastByeRoundByPlayer,
            seed: record.seed
          })
        : {};

    const nextPlannedByes: Record<number, string[]> = {
      ...record.plannedByesByRound,
      ...replannedFutureByes
    };

    let nextRounds = [...record.rounds];
    if (canRegenerateCurrentRound) {
      const regenerated = generateRound({
        roundNumber: currentRound.roundNumber,
        activeParticipants: activeRemaining,
        plannedByes: nextPlannedByes[currentRound.roundNumber] ?? [],
        futurePlannedByesByRound: nextPlannedByes,
        history,
        standings: calculateStandings({
          participants: nextParticipants,
          completedRounds: completedDomain,
          rankingMode: getRankingMode(record)
        }),
        config: record.config,
        seed: record.seed
      });

      const rebuiltRound = this.buildPersistedRound({
        roundNumber: currentRound.roundNumber,
        phase: currentRound.phase,
        stageName: currentRound.stageName,
        durationSeconds: currentRound.durationSeconds,
        matches: regenerated.matches,
        byes: regenerated.byes,
        metrics: regenerated.metrics,
        explanations: regenerated.explanations,
        existingId: currentRound.id
      });

      nextRounds = nextRounds.map((r) => (r.id === currentRound.id ? rebuiltRound : r));
    }

    const updated: TournamentRecord = {
      ...record,
      participants: nextParticipants,
      plannedByesByRound: nextPlannedByes,
      rounds: nextRounds,
      updatedAt: this.nextRevision(record)
    };

    await this.repository.save(updated, { expectedUpdatedAt: record.updatedAt });
    return updated;
  }

  public async getStandings(tournamentId: string): Promise<StandingRow[]> {
    const record = await this.requireTournament(tournamentId);
    return this.computeStandingsForRecord(record);
  }

  public computeStandingsForRecord(record: TournamentRecord): StandingRow[] {
    if (
      getTournamentModality(record) === 'individual_rotating_pairs' &&
      record.config.format === 'individual_swiss'
    ) {
      return calculateIndividualSwissStandings({
        participants: record.participants,
        completedRounds: toCompletedRounds(record, { includePartialMatches: true })
      });
    }
    return calculateStandings({
      participants: record.participants,
      completedRounds: toCompletedRounds(record, { includePartialMatches: true }),
      rankingMode: getRankingMode(record)
    });
  }

  public async getFixedPairStandings(tournamentId: string): Promise<FixedPairStandingRow[]> {
    const record = await this.requireTournament(tournamentId);
    return this.computeFixedPairStandingsForRecord(record);
  }

  public async finalizeSwissTournamentEarly(tournamentId: string): Promise<TournamentRecord> {
    const record = await this.requireActiveTournament(tournamentId);
    const isFixedSwiss =
      getTournamentModality(record) === 'fixed_pairs' && record.fixedPairsFormat === 'swiss';
    const isIndividualSwiss =
      getTournamentModality(record) === 'individual_rotating_pairs' &&
      record.config.format === 'individual_swiss';
    if (!isFixedSwiss && !isIndividualSwiss) {
      throw new InvalidTournamentStateError(
        'La finalización anticipada por bloqueo de cruces solo aplica a torneos suizos.'
      );
    }

    const currentRound = this.requireCurrentRound(record);
    const pendingCount = currentRound.matches.filter((m) => m.status !== 'completed').length;
    if (pendingCount > 0) {
      throw new InvalidTournamentStateError(
        `No se puede finalizar el torneo: aún quedan ${pendingCount} mesas pendientes de resultado.`
      );
    }

    const nowIso = this.nextRevision(record);
    let timer = toTimerState(currentRound, record.config.warningBeforeEndSeconds);
    if (timer.timerStartedAtUtcMs !== null) {
      timer = pauseTimerState(timer, this.nowUtcMs());
    }
    const finalizedRound: PersistedRound = {
      ...applyTimerState(currentRound, timer),
      status: 'completed',
      completedAt: nowIso
    };
    const finalUpdatedRounds = record.rounds.map((r) =>
      r.id === finalizedRound.id ? finalizedRound : r
    );
    const completedRoundsDomain = toCompletedRounds({ ...record, rounds: finalUpdatedRounds });

    const currentCycle = currentRound.cycleNumber ?? currentRound.roundNumber;
    const activeIndividualCount = record.participants.filter((p) => p.status === 'active').length;
    const totalLogicalRounds =
      record.ruleSnapshot?.parameters?.logicalRoundsCount ??
      record.overrideRounds ??
      (isFixedSwiss
        ? getSwissRoundsPlan((record.fixedPairs ?? []).length).recommendedRounds
        : getIndividualSwissRoundsPlan(Math.max(4, activeIndividualCount)).recommendedRounds);

    if (currentCycle >= totalLogicalRounds) {
      throw new InvalidTournamentStateError(
        'El torneo suizo ya alcanzó su última jornada planificada; finalízalo normalmente.'
      );
    }

    const hasRemainingScheduledTurnsInCycle = (record.scheduledRounds ?? []).some(
      (scheduled) =>
        (scheduled.cycleNumber ?? scheduled.roundNumber) === currentCycle &&
        scheduled.roundNumber > currentRound.roundNumber
    );
    const hasIncompletePersistedTurnsInCycle = finalUpdatedRounds.some(
      (r) =>
        (r.cycleNumber ?? r.roundNumber) === currentCycle &&
        (r.status !== 'completed' || r.matches.some((m) => m.status !== 'completed'))
    );
    const expectedMatchesPerCycle = isFixedSwiss
      ? Math.floor((record.fixedPairs ?? []).length / 2)
      : Math.floor(activeIndividualCount / 4);
    const completedMatchesInCurrentCycle = finalUpdatedRounds
      .filter((r) => (r.cycleNumber ?? r.roundNumber) === currentCycle)
      .reduce(
        (acc, r) => acc + r.matches.filter((m) => m.status === 'completed').length,
        0
      );
    if (
      hasRemainingScheduledTurnsInCycle ||
      hasIncompletePersistedTurnsInCycle ||
      completedMatchesInCurrentCycle < expectedMatchesPerCycle
    ) {
      throw new InvalidTournamentStateError(
        `No se puede finalizar anticipadamente el torneo: aún faltan turnos por completar en la Jornada ${currentCycle}.`
      );
    }

    // Re-verify mathematically that next round pairing is truly proven_impossible
    let provenImpossible = false;
    try {
      if (isFixedSwiss) {
        generateFixedPairsSwissCycle({
          pairs: record.fixedPairs ?? [],
          participants: record.participants,
          completedRounds: completedRoundsDomain,
          cycleNumber: currentCycle + 1,
          totalLogicalRounds,
          maxPhysicalTables: record.config.maxPhysicalTables,
          seed: record.seed,
          startingSequentialRoundNumber: currentRound.roundNumber + 1
        });
      } else {
        generateIndividualSwissCycle({
          participants: record.participants,
          completedRounds: completedRoundsDomain,
          cycleNumber: currentCycle + 1,
          totalLogicalRounds,
          maxPhysicalTables: record.config.maxPhysicalTables,
          seed: record.seed,
          startingSequentialRoundNumber: currentRound.roundNumber + 1
        });
      }
    } catch (err) {
      if (err instanceof SwissPairingError && err.reason === 'proven_impossible') {
        provenImpossible = true;
      } else if (err instanceof SwissPairingError) {
        throw new InvalidTournamentStateError(
          'No se demostró imposibilidad matemática (solo se alcanzó el límite de búsqueda del algoritmo); no corresponde finalizar anticipadamente.'
        );
      } else {
        throw err;
      }
    }

    if (!provenImpossible) {
      throw new InvalidTournamentStateError(
        isFixedSwiss
          ? 'Aún existe al menos un emparejamiento válido sin repetir rivales; continúa a la siguiente jornada.'
          : 'Aún existe al menos un emparejamiento válido sin repetir compañeros; continúa a la siguiente jornada.'
      );
    }

    const earlyTermination: EarlyTerminationInfo = {
      reason: 'swiss_pairing_proven_impossible',
      completedLogicalRounds: currentCycle,
      plannedLogicalRounds: totalLogicalRounds,
      endedAt: nowIso,
      note: isFixedSwiss
        ? `Imposibilidad matemática demostrada al intentar generar la Jornada ${currentCycle + 1} sin repetir rivales.`
        : `Imposibilidad matemática demostrada al intentar generar la Jornada ${currentCycle + 1} sin repetir compañeros.`
    };

    let fixedPairChampion: FixedPairChampionSummary | null | undefined;
    if (isFixedSwiss) {
      const finalTeamStandings = calculateFixedPairStandings({
        pairs: record.fixedPairs ?? [],
        participants: record.participants,
        completedRounds: completedRoundsDomain,
        scoringMode: 'swiss'
      });
      fixedPairChampion = resolveFixedPairChampion(
        finalTeamStandings,
        record.config.finalTieBreaker
      );
    }

    const completedEarly: TournamentRecord = {
      ...record,
      status: 'completed',
      rounds: finalUpdatedRounds,
      ...(fixedPairChampion !== undefined ? { fixedPairChampion } : {}),
      finalChampion: null,
      earlyTermination,
      completedAt: nowIso,
      updatedAt: nowIso
    };
    await this.repository.save(completedEarly, { expectedUpdatedAt: record.updatedAt });
    return completedEarly;
  }

  public computeFixedPairStandingsForRecord(record: TournamentRecord): FixedPairStandingRow[] {
    if (getTournamentModality(record) !== 'fixed_pairs') {
      return [];
    }
    return calculateFixedPairStandings({
      pairs: record.fixedPairs ?? [],
      participants: record.participants,
      completedRounds: toCompletedRounds(record, { includePartialMatches: true }),
      scoringMode: record.fixedPairsFormat === 'swiss' ? 'swiss' : 'round_robin'
    });
  }

  // =========================================================================
  // Helpers privados
  // =========================================================================

  private buildPersistedRound(input: {
    roundNumber: number;
    phase: PersistedRound['phase'];
    stageName: string;
    cycleNumber?: number;
    turnNumber?: number;
    durationSeconds: number;
    matches: ReadonlyArray<{
      tableNumber: number;
      pairA: [string, string];
      pairB: [string, string];
      pairAId?: string;
      pairBId?: string;
    }>;
    byes: readonly string[];
    byePairIds?: readonly string[];
    metrics: PersistedRound['metrics'];
    explanations: readonly string[];
    existingId?: string;
  }): PersistedRound {
    return {
      id: input.existingId ?? this.generateId('rnd'),
      roundNumber: input.roundNumber,
      phase: input.phase,
      stageName: input.stageName,
      ...(input.cycleNumber !== undefined ? { cycleNumber: input.cycleNumber } : {}),
      ...(input.turnNumber !== undefined ? { turnNumber: input.turnNumber } : {}),
      status: 'pending',
      durationSeconds: input.durationSeconds,
      elapsedBeforeRunMs: 0,
      timerStartedAtUtcMs: null,
      warningFiredAtUtcMs: null,
      expiredFiredAtUtcMs: null,
      matches: input.matches.map((m) => ({
        id: this.generateId('mch'),
        tableNumber: m.tableNumber,
        pairA: m.pairA,
        pairB: m.pairB,
        ...(m.pairAId !== undefined ? { pairAId: m.pairAId } : {}),
        ...(m.pairBId !== undefined ? { pairBId: m.pairBId } : {}),
        status: 'pending',
        pairAScore: null,
        pairBScore: null,
        winnerPair: null,
        outcome: null,
        endedBy: null,
        recordedAt: null
      })),
      byes: [...input.byes],
      ...(input.byePairIds !== undefined ? { byePairIds: [...input.byePairIds] } : {}),
      eliminatedParticipantIds: [],
      metrics: input.metrics,
      explanations: [...input.explanations],
      startedAt: null,
      completedAt: null
    };
  }

  private async requireFixedPairsDraft(id: string): Promise<TournamentRecord> {
    const record = await this.requireEditableDraft(id);
    if (getTournamentModality(record) !== 'fixed_pairs') {
      throw new InvalidTournamentStateError(
        'Esta operación solo está disponible para torneos en modalidad por parejas fijas.'
      );
    }
    return record;
  }

  private async saveRoundProgressionWithConflictRetry(
    nextRecord: TournamentRecord,
    expectedUpdatedAt: string,
    closingRoundNumber: number
  ): Promise<TournamentRecord> {
    try {
      await this.repository.save(nextRecord, { expectedUpdatedAt });
      return nextRecord;
    } catch (err) {
      if (err instanceof Error && err.name === 'StorageConflictError') {
        const latest = await this.repository.getById(nextRecord.id);
        if (
          latest &&
          (latest.status === 'completed' || latest.currentRoundNumber > closingRoundNumber)
        ) {
          return latest;
        }
      }
      throw err;
    }
  }

  // updatedAt is also the repository's compare-and-swap token. A second
  // write in the same millisecond (or a clock rollback) must invalidate it.
  private nextRevision(record: TournamentRecord): string {
    const now = this.nowIso();
    const previous = Date.parse(record.updatedAt);
    return Date.parse(now) <= previous ? new Date(previous + 1).toISOString() : now;
  }

  private async saveUpdatedRound(
    record: TournamentRecord,
    updatedRound: PersistedRound
  ): Promise<TournamentRecord> {
    const updated: TournamentRecord = {
      ...record,
      rounds: record.rounds.map((r) => (r.id === updatedRound.id ? updatedRound : r)),
      updatedAt: this.nextRevision(record)
    };
    await this.repository.save(updated, { expectedUpdatedAt: record.updatedAt });
    return updated;
  }

  private resolveEffectiveConfig(
    config: TournamentConfig,
    activeCount: number,
    strictRequestedFormat: boolean
  ): TournamentConfig {
    if (!strictRequestedFormat && config.format === 'rounds_all_play' && activeCount % 4 !== 0) {
      return {
        ...config,
        format: 'qualifying_elimination'
      };
    }
    return config;
  }

  private async requireTournament(id: string): Promise<TournamentRecord> {
    const record = await this.repository.getById(id);
    if (!record) {
      throw new DomainValidationError(`No se encontró el torneo con ID "${id}".`);
    }
    return record;
  }

  private async requireEditableDraft(id: string): Promise<TournamentRecord> {
    const record = await this.requireTournament(id);
    if (record.status !== 'draft' && record.status !== 'ready') {
      throw new InvalidTournamentStateError(
        'El torneo ya fue iniciado y su inscripción o sorteo inicial no puede modificarse.'
      );
    }
    return record;
  }

  private async requireActiveTournament(id: string): Promise<TournamentRecord> {
    const record = await this.requireTournament(id);
    if (record.status !== 'in_progress') {
      throw new InvalidTournamentStateError(
        'Esta operación solo está disponible en un torneo en curso.'
      );
    }
    return record;
  }

  private requireCurrentRound(record: TournamentRecord): PersistedRound {
    const round =
      record.rounds.find((r) => r.roundNumber === record.currentRoundNumber) ??
      record.rounds[record.rounds.length - 1];
    if (!round) {
      throw new InvalidTournamentStateError('El torneo no tiene una ronda activa.');
    }
    return round;
  }
}
