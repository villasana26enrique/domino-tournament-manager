import { DomainValidationError } from '../domain/errors.js';
import type {
  CompletedRound,
  CoreLocale,
  FixedPair,
  FixedPairsFormat,
  GeneratedRound,
  MatchEndReason,
  MatchOutcome,
  PairSide,
  Participant,
  RecordedMatch,
  RoundPhase,
  StructuredRulesDocument,
  TournamentConfig,
  TournamentModality
} from '../domain/types.js';
import { calculateFixedPairStandings } from './fixed-pairs-ranking.js';
import { calculateIndividualSwissStandings } from './individual-swiss-scheduler.js';
import { calculateStandings } from './ranking-calculator.js';

export type AssignmentsScope = 'turn' | 'jornada';

export interface AssignmentsMatchInput {
  id?: string;
  tableNumber: number;
  pairA: [string, string];
  pairB: [string, string];
  pairAId?: string;
  pairBId?: string;
  status?: 'pending' | 'completed';
  pairAScore?: number | null;
  pairBScore?: number | null;
  winnerPair?: PairSide | null;
  outcome?: MatchOutcome | null;
  endedBy?: MatchEndReason | null;
}

export interface AssignmentsRoundInput {
  id?: string;
  roundNumber: number;
  phase: RoundPhase;
  stageName: string;
  cycleNumber?: number;
  turnNumber?: number;
  status?: string;
  matches: AssignmentsMatchInput[];
  byes: string[];
  byePairIds?: string[];
  eliminatedParticipantIds?: string[];
  metrics: GeneratedRound['metrics'];
  explanations: string[];
}

export interface AssignmentsTournamentInput {
  id: string;
  name: string;
  modality?: TournamentModality;
  fixedPairsFormat?: FixedPairsFormat;
  fixedPairs?: FixedPair[];
  scheduledRounds?: GeneratedRound[];
  participants: Participant[];
  currentRoundNumber: number;
  overrideRounds?: number | null;
  ruleSnapshot?: StructuredRulesDocument | null;
  config: TournamentConfig;
  rounds: AssignmentsRoundInput[];
}

export interface TableSeatEntry {
  entityId: string;
  number: number;
  displayName: string;
  side: PairSide;
  seatCode: string;
  wins: number;
  draws: number;
  losses: number;
  pointDiff: number;
  matchPoints: number;
}

export interface TableSheetItem {
  roundNumber: number;
  turnNumber: number;
  tableNumber: number;
  matchId: string;
  status: 'pending' | 'completed';
  pairAScore: number | null;
  pairBScore: number | null;
  teamA: TableSeatEntry[];
  teamB: TableSeatEntry[];
  searchHaystack: string;
}

export interface AssignmentByeItem {
  entityId: string;
  number: number;
  displayName: string;
  label: string;
  wins: number;
  draws: number;
  losses: number;
  pointDiff: number;
  matchPoints: number;
  searchHaystack: string;
}

export interface RoundAssignmentsSummary {
  tournamentId: string;
  tournamentName: string;
  modality: TournamentModality;
  locale: CoreLocale;
  scope: AssignmentsScope;
  cycleNumber: number;
  totalCycles: number;
  turnNumber: number;
  turnsInCycle: number;
  hasMultipleTurns: boolean;
  stageName: string;
  targetScore: number;
  tables: TableSheetItem[];
  byes: AssignmentByeItem[];
}

interface EntityStatsSnapshot {
  wins: number;
  draws: number;
  losses: number;
  pointDiff: number;
  matchPoints: number;
}

const ZERO_STATS: EntityStatsSnapshot = {
  wins: 0,
  draws: 0,
  losses: 0,
  pointDiff: 0,
  matchPoints: 0
};

function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function formatPlayerSeatCode(playerNumber: number, side: PairSide): string {
  return `${playerNumber}${side}`;
}

function toPriorCompletedRounds(
  tournament: AssignmentsTournamentInput,
  cycleNumber: number,
  targetRoundNumber: number,
  hasCycles: boolean
): CompletedRound[] {
  return tournament.rounds
    .filter((r) =>
      hasCycles
        ? (r.cycleNumber ?? r.roundNumber) < cycleNumber
        : r.roundNumber < targetRoundNumber
    )
    .map((r) => {
      const completedMatches: RecordedMatch[] = r.matches
        .filter(
          (m) =>
            m.status === 'completed' &&
            m.pairAScore !== null &&
            m.pairAScore !== undefined &&
            m.pairBScore !== null &&
            m.pairBScore !== undefined &&
            m.outcome !== null &&
            m.outcome !== undefined
        )
        .map((m, idx) => ({
          matchId: m.id ?? `m-${r.roundNumber}-${idx + 1}`,
          roundNumber: r.roundNumber,
          tableNumber: m.tableNumber,
          pairA: m.pairA,
          pairB: m.pairB,
          ...(m.pairAId !== undefined ? { pairAId: m.pairAId } : {}),
          ...(m.pairBId !== undefined ? { pairBId: m.pairBId } : {}),
          status: 'completed',
          pairAScore: m.pairAScore!,
          pairBScore: m.pairBScore!,
          winnerPair: m.winnerPair ?? null,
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
        eliminatedParticipantIds: r.eliminatedParticipantIds ?? [],
        metrics: r.metrics,
        explanations: r.explanations
      };
    });
}

function buildPreRoundStatsMap(
  tournament: AssignmentsTournamentInput,
  priorCompletedRounds: CompletedRound[]
): Map<string, EntityStatsSnapshot> {
  const map = new Map<string, EntityStatsSnapshot>();
  const modality: TournamentModality =
    tournament.modality === 'fixed_pairs' ? 'fixed_pairs' : 'individual_rotating_pairs';

  if (modality === 'fixed_pairs') {
    const scoringMode = tournament.fixedPairsFormat === 'swiss' ? 'swiss' : 'round_robin';
    const rows = calculateFixedPairStandings({
      pairs: tournament.fixedPairs ?? [],
      participants: tournament.participants,
      completedRounds: priorCompletedRounds,
      scoringMode
    });
    for (const row of rows) {
      map.set(row.pairId, {
        wins: row.wins,
        draws: row.draws,
        losses: row.losses,
        pointDiff: row.pointDiff,
        matchPoints: row.matchPoints
      });
    }
    return map;
  }

  if (tournament.config.format === 'individual_swiss') {
    const rows = calculateIndividualSwissStandings({
      participants: tournament.participants,
      completedRounds: priorCompletedRounds
    });
    for (const row of rows) {
      map.set(row.participantId, {
        wins: row.wins,
        draws: row.draws,
        losses: row.losses,
        pointDiff: row.pointDiff,
        matchPoints: row.matchPoints
      });
    }
    return map;
  }

  const rankingMode =
    tournament.ruleSnapshot?.parameters.rankingMode ??
    (tournament.config.format === 'rounds_all_play' ? 'equal_games' : 'unequal_games');
  const rows = calculateStandings({
    participants: tournament.participants,
    completedRounds: priorCompletedRounds,
    rankingMode
  });
  for (const row of rows) {
    map.set(row.participantId, {
      wins: row.wins,
      draws: row.draws,
      losses: row.losses,
      pointDiff: row.pointDiff,
      matchPoints: row.matchPoints
    });
  }
  return map;
}

export function buildRoundAssignmentsSummary(
  tournament: AssignmentsTournamentInput,
  options?: {
    roundNumber?: number;
    scope?: AssignmentsScope;
    locale?: CoreLocale;
  }
): RoundAssignmentsSummary {
  const locale: CoreLocale = options?.locale ?? 'es';
  const requestedScope: AssignmentsScope = options?.scope ?? 'turn';
  const targetRoundNumber = options?.roundNumber ?? tournament.currentRoundNumber;

  const targetRound =
    tournament.rounds.find((r) => r.roundNumber === targetRoundNumber) ??
    tournament.rounds[tournament.rounds.length - 1];
  if (!targetRound) {
    throw new DomainValidationError('No hay rondas disponibles para mostrar asignaciones.');
  }

  const modality: TournamentModality =
    tournament.modality === 'fixed_pairs' ? 'fixed_pairs' : 'individual_rotating_pairs';
  const isFixedPairs = modality === 'fixed_pairs';
  const hasCycles = targetRound.cycleNumber !== undefined;
  const cycleNumber = targetRound.cycleNumber ?? targetRound.roundNumber;
  const turnNumber = targetRound.turnNumber ?? 1;

  // Total cycles & turns in cycle
  const snapshotCycles = tournament.ruleSnapshot?.parameters.logicalRoundsCount;
  let totalCycles: number;
  if (snapshotCycles !== undefined && Number.isInteger(snapshotCycles) && snapshotCycles > 0) {
    totalCycles = snapshotCycles;
  } else if (tournament.fixedPairsFormat === 'swiss' || tournament.config.format === 'individual_swiss') {
    const maxSeenCycle = Math.max(
      cycleNumber,
      ...tournament.rounds.map((r) => r.cycleNumber ?? 1)
    );
    totalCycles = tournament.overrideRounds ?? maxSeenCycle;
  } else if (isFixedPairs) {
    const pairsCount = tournament.fixedPairs?.length ?? 0;
    totalCycles = pairsCount % 2 === 0 ? Math.max(1, pairsCount - 1) : Math.max(1, pairsCount);
  } else {
    totalCycles = Math.max(
      tournament.overrideRounds ?? 1,
      tournament.rounds.length,
      cycleNumber
    );
  }

  const cycleRoundsByNumber = new Map<number, AssignmentsRoundInput>();
  if (hasCycles) {
    for (const scheduled of tournament.scheduledRounds ?? []) {
      if ((scheduled.cycleNumber ?? scheduled.roundNumber) === cycleNumber) {
        cycleRoundsByNumber.set(scheduled.roundNumber, {
          roundNumber: scheduled.roundNumber,
          phase: scheduled.phase ?? 'regular',
          stageName: scheduled.stageName ?? `Jornada ${cycleNumber}`,
          ...(scheduled.cycleNumber !== undefined ? { cycleNumber: scheduled.cycleNumber } : {}),
          ...(scheduled.turnNumber !== undefined ? { turnNumber: scheduled.turnNumber } : {}),
          status: 'pending',
          matches: scheduled.matches.map((m, idx) => ({
            id: `sched-${scheduled.roundNumber}-${idx + 1}`,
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
            endedBy: null
          })),
          byes: scheduled.byes,
          ...(scheduled.byePairIds !== undefined ? { byePairIds: scheduled.byePairIds } : {}),
          eliminatedParticipantIds: [],
          metrics: scheduled.metrics,
          explanations: scheduled.explanations
        });
      }
    }
    for (const persisted of tournament.rounds) {
      if ((persisted.cycleNumber ?? persisted.roundNumber) === cycleNumber) {
        cycleRoundsByNumber.set(persisted.roundNumber, persisted);
      }
    }
  }

  const sortedCycleRounds = hasCycles
    ? [...cycleRoundsByNumber.values()].sort(
        (a, b) => (a.turnNumber ?? a.roundNumber) - (b.turnNumber ?? b.roundNumber)
      )
    : [targetRound];

  const turnsInCycle = Math.max(1, sortedCycleRounds.length, turnNumber);
  const effectiveScope: AssignmentsScope =
    hasCycles && requestedScope === 'jornada' ? 'jornada' : 'turn';
  const includedRounds = effectiveScope === 'jornada' ? sortedCycleRounds : [targetRound];

  const priorCompletedRounds = toPriorCompletedRounds(
    tournament,
    cycleNumber,
    targetRound.roundNumber,
    hasCycles
  );
  const statsByEntityId = buildPreRoundStatsMap(tournament, priorCompletedRounds);

  const participantById = new Map(tournament.participants.map((p) => [p.id, p]));
  const pairById = new Map((tournament.fixedPairs ?? []).map((p) => [p.id, p]));

  const buildIndividualSeat = (playerId: string, side: PairSide): TableSeatEntry => {
    const participant = participantById.get(playerId);
    const num = participant?.number ?? 0;
    const displayName = participant?.displayName ?? playerId;
    const stats = statsByEntityId.get(playerId) ?? ZERO_STATS;
    return {
      entityId: playerId,
      number: num,
      displayName,
      side,
      seatCode: formatPlayerSeatCode(num, side),
      wins: stats.wins,
      draws: stats.draws,
      losses: stats.losses,
      pointDiff: stats.pointDiff,
      matchPoints: stats.matchPoints
    };
  };

  const buildFixedPairSeat = (
    pairId: string | undefined,
    fallbackPlayers: [string, string],
    side: PairSide
  ): TableSeatEntry => {
    const pair = pairId ? pairById.get(pairId) : undefined;
    const num = pair?.number ?? 0;
    const fallbackNames = fallbackPlayers
      .map((pid) => participantById.get(pid)?.displayName ?? pid)
      .join(' / ');
    const displayName = pair?.displayName ?? fallbackNames;
    const entityId = pair?.id ?? pairId ?? `${fallbackPlayers[0]}-${fallbackPlayers[1]}`;
    const stats = statsByEntityId.get(entityId) ?? ZERO_STATS;
    return {
      entityId,
      number: num,
      displayName,
      side,
      seatCode: num > 0 ? `#${num}` : side,
      wins: stats.wins,
      draws: stats.draws,
      losses: stats.losses,
      pointDiff: stats.pointDiff,
      matchPoints: stats.matchPoints
    };
  };

  const tables: TableSheetItem[] = [];
  const byeSeenIds = new Set<string>();
  const byes: AssignmentByeItem[] = [];

  for (const r of includedRounds) {
    const rTurn = r.turnNumber ?? 1;
    const sortedMatches = [...r.matches].sort((a, b) => a.tableNumber - b.tableNumber);
    for (let idx = 0; idx < sortedMatches.length; idx += 1) {
      const m = sortedMatches[idx]!;
      const teamA: TableSeatEntry[] = isFixedPairs
        ? [buildFixedPairSeat(m.pairAId, m.pairA, 'A')]
        : [buildIndividualSeat(m.pairA[0], 'A'), buildIndividualSeat(m.pairA[1], 'A')];
      const teamB: TableSeatEntry[] = isFixedPairs
        ? [buildFixedPairSeat(m.pairBId, m.pairB, 'B')]
        : [buildIndividualSeat(m.pairB[0], 'B'), buildIndividualSeat(m.pairB[1], 'B')];

      const seats = [...teamA, ...teamB];
      const seatTokens = seats
        .map((s) => `${s.number} #${s.number} ${s.seatCode} ${s.displayName}`)
        .join(' ');
      const haystack = normalizeSearchText(
        ` __table_${m.tableNumber}__ __turn_${rTurn}__ mesa ${m.tableNumber} table ${m.tableNumber} turno ${rTurn} turn ${rTurn} ${seatTokens} `
      );

      tables.push({
        roundNumber: r.roundNumber,
        turnNumber: rTurn,
        tableNumber: m.tableNumber,
        matchId: m.id ?? `m-${r.roundNumber}-${m.tableNumber}-${idx + 1}`,
        status: m.status === 'completed' ? 'completed' : 'pending',
        pairAScore: m.pairAScore ?? null,
        pairBScore: m.pairBScore ?? null,
        teamA,
        teamB,
        searchHaystack: haystack
      });
    }

    if (isFixedPairs && (r.byePairIds?.length ?? 0) > 0) {
      for (const pairId of r.byePairIds!) {
        if (byeSeenIds.has(pairId)) continue;
        byeSeenIds.add(pairId);
        const pair = pairById.get(pairId);
        const num = pair?.number ?? 0;
        const displayName = pair?.displayName ?? pairId;
        const stats = statsByEntityId.get(pairId) ?? ZERO_STATS;
        const label = num > 0 ? `#${num} ${displayName}` : displayName;
        byes.push({
          entityId: pairId,
          number: num,
          displayName,
          label,
          wins: stats.wins,
          draws: stats.draws,
          losses: stats.losses,
          pointDiff: stats.pointDiff,
          matchPoints: stats.matchPoints,
          searchHaystack: normalizeSearchText(`${num} #${num} ${displayName} descanso bye`)
        });
      }
    } else {
      for (const playerId of r.byes) {
        if (byeSeenIds.has(playerId)) continue;
        byeSeenIds.add(playerId);
        const participant = participantById.get(playerId);
        const num = participant?.number ?? 0;
        const displayName = participant?.displayName ?? playerId;
        const stats = statsByEntityId.get(playerId) ?? ZERO_STATS;
        const label = num > 0 ? `#${num} ${displayName}` : displayName;
        byes.push({
          entityId: playerId,
          number: num,
          displayName,
          label,
          wins: stats.wins,
          draws: stats.draws,
          losses: stats.losses,
          pointDiff: stats.pointDiff,
          matchPoints: stats.matchPoints,
          searchHaystack: normalizeSearchText(`${num} #${num} ${displayName} descanso bye`)
        });
      }
    }
  }

  tables.sort((a, b) =>
    a.turnNumber !== b.turnNumber ? a.turnNumber - b.turnNumber : a.tableNumber - b.tableNumber
  );

  return {
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    modality,
    locale,
    scope: effectiveScope,
    cycleNumber,
    totalCycles: Math.max(totalCycles, cycleNumber),
    turnNumber,
    turnsInCycle,
    hasMultipleTurns: turnsInCycle > 1,
    stageName: targetRound.stageName,
    targetScore: tournament.config.targetScore,
    tables,
    byes
  };
}

export function filterRoundAssignments(
  summary: RoundAssignmentsSummary,
  query: string
): RoundAssignmentsSummary {
  const normalized = normalizeSearchText(query)
    .replace(/\b(?:mesa|table)\s+(\d+)\b/g, '__table_$1__')
    .replace(/\b(?:turno|turn)\s+(\d+)\b/g, '__turn_$1__');
  if (!normalized) return summary;

  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return summary;

  const matchesHaystack = (haystack: string) => {
    const padded = ` ${haystack} `;
    return tokens.every((tok) =>
      tok.startsWith('__table_') || tok.startsWith('__turn_')
        ? padded.includes(` ${tok} `)
        : haystack.includes(tok)
    );
  };

  return {
    ...summary,
    tables: summary.tables.filter((t) => matchesHaystack(t.searchHaystack)),
    byes: summary.byes.filter((b) => matchesHaystack(b.searchHaystack))
  };
}
