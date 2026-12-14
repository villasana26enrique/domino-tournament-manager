import {
  generateFixedPairsRules,
  generateTournamentRules,
  type EliminationStagePlan,
  type FixedPairsFormatAvailability,
  type FormatAvailability,
  type RoundPlanRecommendation,
  type StructuredRulesDocument,
  type TournamentConfig
} from '../core/index.js';
import type {
  PersistedRound,
  TournamentRecord
} from '../application/ports/tournament-repository.js';
import type { Locale } from './locale.js';

export interface RoundCycleMeta {
  cycleNumber: number;
  totalCycles: number;
  turnNumber: number;
  turnsInCycle: number;
}

export function resolveRoundCycleMeta(
  tournament: Pick<
    TournamentRecord,
    | 'modality'
    | 'fixedPairsFormat'
    | 'fixedPairs'
    | 'participants'
    | 'overrideRounds'
    | 'ruleSnapshot'
    | 'rounds'
    | 'scheduledRounds'
    | 'config'
  >,
  round: Pick<PersistedRound, 'cycleNumber' | 'turnNumber'>
): RoundCycleMeta | null {
  if (round.cycleNumber === undefined) return null;

  const isIndividualSwiss =
    tournament.modality !== 'fixed_pairs' && tournament.config?.format === 'individual_swiss';
  const snapshotCycles = tournament.ruleSnapshot?.parameters.logicalRoundsCount;
  let totalCycles: number;
  if (snapshotCycles !== undefined && Number.isInteger(snapshotCycles) && snapshotCycles > 0) {
    totalCycles = snapshotCycles;
  } else if (tournament.fixedPairsFormat === 'swiss' || isIndividualSwiss) {
    const maxSeenCycle = Math.max(
      round.cycleNumber,
      ...tournament.rounds.map((r) => r.cycleNumber ?? 1)
    );
    totalCycles = tournament.overrideRounds ?? maxSeenCycle;
  } else {
    const pairsCount = tournament.fixedPairs?.length ?? 0;
    totalCycles = pairsCount % 2 === 0 ? Math.max(1, pairsCount - 1) : Math.max(1, pairsCount);
  }

  const scheduledTurnsInCycle = (tournament.scheduledRounds ?? []).filter(
    (r) => r.cycleNumber === round.cycleNumber
  ).length;
  const startedTurnsInCycle = tournament.rounds.filter(
    (r) => r.cycleNumber === round.cycleNumber
  ).length;
  const activePairsCount = (tournament.fixedPairs ?? []).filter((p) => p.status === 'active').length;
  const activePlayersCount = (tournament.participants ?? []).filter(
    (p) => p.status === 'active'
  ).length;
  const matchesPerCycle = isIndividualSwiss
    ? Math.floor(activePlayersCount / 4)
    : Math.floor(activePairsCount / 2);
  const maxTables = tournament.config?.maxPhysicalTables ?? null;
  const computedTurnsFromConfig =
    matchesPerCycle > 0 && maxTables !== null
      ? Math.ceil(matchesPerCycle / Math.max(1, Math.min(maxTables, matchesPerCycle)))
      : 1;
  const turnsInCycle = Math.max(
    1,
    scheduledTurnsInCycle,
    startedTurnsInCycle,
    computedTurnsFromConfig,
    round.turnNumber ?? 1
  );

  return {
    cycleNumber: round.cycleNumber,
    totalCycles: Math.max(totalCycles, round.cycleNumber),
    turnNumber: round.turnNumber ?? 1,
    turnsInCycle
  };
}

export function formatCycleTurnProgress(meta: RoundCycleMeta, locale: Locale): string {
  if (locale === 'en') {
    return meta.turnsInCycle > 1
      ? `Round ${meta.cycleNumber} of ${meta.totalCycles} — Turn ${meta.turnNumber} of ${meta.turnsInCycle}`
      : `Round ${meta.cycleNumber} of ${meta.totalCycles}`;
  }
  return meta.turnsInCycle > 1
    ? `Jornada ${meta.cycleNumber} de ${meta.totalCycles} — Turno ${meta.turnNumber} de ${meta.turnsInCycle}`
    : `Jornada ${meta.cycleNumber} de ${meta.totalCycles}`;
}

export function formatActiveRoundProgress(
  tournament: Pick<
    TournamentRecord,
    | 'modality'
    | 'fixedPairsFormat'
    | 'fixedPairs'
    | 'participants'
    | 'overrideRounds'
    | 'ruleSnapshot'
    | 'rounds'
    | 'scheduledRounds'
    | 'config'
    | 'currentRoundNumber'
    | 'plannedRounds'
  >,
  round: Pick<PersistedRound, 'cycleNumber' | 'turnNumber' | 'stageName'> | undefined,
  locale: Locale,
  targetScore: number,
  fallback: (stage: string, cur: number, total: number, target: number) => string
): string {
  const cycleMeta = round ? resolveRoundCycleMeta(tournament, round) : null;
  if (cycleMeta) {
    const prefix = formatCycleTurnProgress(cycleMeta, locale);
    return locale === 'en'
      ? `${prefix} · Target ${targetScore} pts`
      : `${prefix} · Meta ${targetScore} pts`;
  }
  return fallback(
    localizeStageName(round?.stageName ?? `Ronda ${tournament.currentRoundNumber}`, locale),
    tournament.currentRoundNumber,
    tournament.plannedRounds,
    targetScore
  );
}

export function localizeStageName(stageName: string, locale: Locale): string {
  if (locale === 'es') return stageName;
  if (stageName === 'Clasificatoria 1') return 'Qualifying Round 1';
  if (stageName === 'Clasificatoria 2 (Corte)') return 'Qualifying Round 2 (Cut)';
  if (stageName === 'Cuartos de Final') return 'Quarterfinals';
  if (stageName === 'Semifinal') return 'Semifinals';
  if (stageName === 'Gran Final') return 'Grand Final';

  const cycleTurnMatch = /^Jornada (\d+) · Turno (\d+)$/.exec(stageName);
  if (cycleTurnMatch) {
    return `Round ${cycleTurnMatch[1]} · Turn ${cycleTurnMatch[2]}`;
  }
  const cycleMatch = /^Jornada (\d+)$/.exec(stageName);
  if (cycleMatch) {
    return `Round ${cycleMatch[1]}`;
  }
  const roundMatch = /^Ronda (\d+)$/.exec(stageName);
  if (roundMatch) {
    return `Round ${roundMatch[1]}`;
  }
  const topMatch = /^Eliminatoria Top (\d+)$/.exec(stageName);
  if (topMatch) {
    return `Knockout Top ${topMatch[1]}`;
  }
  return stageName;
}

export function localizeFixedPairsFormatAvailability(
  option: FixedPairsFormatAvailability,
  pairCount: number,
  locale: Locale
): FixedPairsFormatAvailability {
  if (locale === 'es') return option;
  if (option.format === 'round_robin') {
    const matches = (pairCount * (pairCount - 1)) / 2;
    return {
      ...option,
      title: 'Round Robin (All vs All)',
      reason: `Every pair faces every other pair exactly once (${matches} matches total), with fair table rotation and balanced byes if N is odd.`
    };
  }
  if (option.format === 'swiss') {
    return {
      ...option,
      title: 'Swiss System',
      reason: option.available
        ? 'Score-based progressive rounds without repeating opponents. Rotating bye (+1 pt) if N is odd.'
        : 'Requires at least 4 fixed pairs for Swiss pairing.'
    };
  }
  return {
    ...option,
    title: 'Single Elimination',
    reason: 'Coming soon for Fixed Pairs tournaments.'
  };
}

export function localizeRuntimeLabel(runtimeLabel: string, locale: Locale): string {
  if (locale === 'en') {
    if (runtimeLabel.includes('SQLite')) return 'Local SQLite (Desktop)';
    if (runtimeLabel.includes('pruebas') || runtimeLabel.includes('Test')) return 'Test environment';
    return 'Local browser storage';
  }
  if (runtimeLabel.includes('SQLite')) return 'SQLite local (Desktop)';
  if (runtimeLabel.includes('pruebas')) return 'Entorno de pruebas';
  return 'Guardado local en navegador';
}

export function localizeFormatAvailability(
  option: FormatAvailability,
  participantCount: number,
  locale: Locale
): FormatAvailability {
  if (locale === 'es') return option;

  const isMultipleOf4 = participantCount % 4 === 0;
  const lowerMultiple = Math.floor(participantCount / 4) * 4;
  const upperMultiple = lowerMultiple + 4;
  const missingForUp = upperMultiple - participantCount;
  const excessForDown = participantCount - lowerMultiple;

  const fullTables = Math.floor(participantCount / 4);
  const remainderByes = participantCount % 4;

  if (option.format === 'individual_swiss') {
    return {
      ...option,
      title: 'Swiss System — Rotating Partners',
      reason: isMultipleOf4
        ? `Progressive standings-based rounds across ${fullTables} exact tables (0 byes): rotating partners without repeating and opponents allowed to repeat.`
        : `Progressive standings-based rounds across ${fullTables} tables and ${remainderByes} rotating ${
            remainderByes === 1 ? 'bye (+1 pt)' : 'byes (+1 pt)'
          }: rotating partners without repeating and opponents allowed to repeat.`
    };
  }

  if (option.format === 'rounds_all_play') {
    return {
      ...option,
      title: 'Fixed Rounds (Everyone Plays All Rounds)',
      reason: isMultipleOf4
        ? `With ${participantCount} players, ${participantCount / 4} exact tables run with 0 byes: everyone plays all rounds.`
        : `Only available for multiples of 4 to prevent bye disadvantages. With ${participantCount} players, ${excessForDown} extra (for ${lowerMultiple}) or ${missingForUp} more needed (for ${upperMultiple}).`
    };
  }

  return {
    ...option,
    title: 'Qualifying + Knockouts to the Grand Final',
    reason: isMultipleOf4
      ? 'Two qualifying rounds followed by exact multiple-of-4 knockouts down to a 4-player Grand Final.'
      : `Recommended for ${participantCount} players: short qualifying (random R1 free pass for resting players) followed by exact knockout rounds with zero byes to the Grand Final.`
  };
}

export function localizePlanExplanations(
  explanations: readonly string[],
  locale: Locale
): string[] {
  if (locale === 'es') return [...explanations];

  return explanations.map((line) => {
    if (line.startsWith('Modalidad seleccionada:')) {
      return 'Selected format: Qualifying + Knockouts to the Grand Final (fair 2-round qualifier followed by exact multiple-of-4 knockouts).';
    }
    if (line.startsWith('Estructura de fases:')) {
      return line
        .replace('Estructura de fases:', 'Stage progression:')
        .replaceAll('Clasificatoria 1', 'Qualifying Round 1')
        .replaceAll('Clasificatoria 2 (Corte)', 'Qualifying Round 2 (Cut)')
        .replaceAll('Cuartos de Final', 'Quarterfinals')
        .replaceAll('Semifinal', 'Semifinals')
        .replaceAll('Gran Final', 'Grand Final')
        .replaceAll(' jug.,', 'p,')
        .replaceAll(' mesas)', ' tables)')
        .replaceAll(' mesa)', ' table)');
    }
    if (line.startsWith('En Ronda 1 descansan')) {
      return 'In Qualifying Round 1, resting players receive a free pass to Round 2; in Round 2 they play obligatorily and R2 byes prioritize Round 1 winners so no R1 loser misses their second qualifying game.';
    }
    if (line.startsWith('Con ')) {
      return 'Exact tables across all stages with zero byes.';
    }
    if (line.startsWith('La Gran Final se decide')) {
      return 'The Grand Final is decided in 1 decisive match of 4 finalists: crowning the Winning Final Pair and the Individual Champion.';
    }
    if (line.startsWith('Duración estimada:')) {
      return 'Estimated duration includes round time and transitions between rounds.';
    }
    return line;
  });
}

export function localizeRulesDocument(
  snapshot: StructuredRulesDocument,
  config: TournamentConfig,
  eliminationStages: readonly EliminationStagePlan[] | null,
  locale: Locale
): StructuredRulesDocument {
  if (locale === 'es') return snapshot;

  const p = snapshot.parameters;
  if (snapshot.modality === 'fixed_pairs') {
    const pairCount = p.pairCount ?? Math.floor(p.participantCount / 2);
    const fixedPairsFormat = p.fixedPairsFormat ?? 'round_robin';
    const totalMatches = p.totalMatches ?? Math.floor((pairCount * (pairCount - 1)) / 2);
    const logicalRoundsCount =
      p.logicalRoundsCount ?? (pairCount % 2 === 0 ? Math.max(1, pairCount - 1) : pairCount);

    return generateFixedPairsRules({
      pairCount,
      pairFormationMode: p.pairFormationMode ?? 'manual',
      fixedPairsFormat,
      schedule: {
        pairCount,
        totalMatches,
        logicalRoundsCount,
        totalTurns: p.plannedRounds,
        tablesPerTurn: p.tablesPerRound,
        byesPerCycle: p.byesPerRound,
        estimatedDurationMinutes: p.estimatedDurationMinutes,
        rounds: []
      },
      config,
      locale
    });
  }

  const syntheticPlan: RoundPlanRecommendation = {
    math: {
      participantCount: p.participantCount,
      tablesPerRound: p.tablesPerRound,
      activePerRound: p.tablesPerRound * 4,
      byesPerRound: p.byesPerRound,
      maxPossibleTables: Math.floor(p.participantCount / 4),
      minEqualRounds: 1,
      consecutiveByesUnavoidable: false
    },
    recommendedRounds: p.plannedRounds,
    selectedRounds: p.plannedRounds,
    equalGamesAchieved: p.equalGamesAchieved,
    minGamesPerPlayer: p.minGamesPerPlayer,
    maxGamesPerPlayer: p.maxGamesPerPlayer,
    minByesPerPlayer: 0,
    maxByesPerPlayer: p.equalGamesAchieved ? 0 : 1,
    rankingMode: p.rankingMode,
    estimatedDurationMinutes: p.estimatedDurationMinutes,
    candidates: [],
    explanations: [],
    warnings: []
  };

  const meta =
    snapshot.format === 'individual_swiss'
      ? {
          ...(p.logicalRoundsCount !== undefined ? { logicalRoundsCount: p.logicalRoundsCount } : {}),
          ...(p.totalMatches !== undefined ? { totalMatches: p.totalMatches } : {})
        }
      : undefined;

  return generateTournamentRules(
    syntheticPlan,
    { ...config, format: snapshot.format },
    eliminationStages,
    locale,
    meta
  );
}

export function localizePinError(err: string | null, locale: Locale): string | null {
  if (!err || locale === 'es') return err;
  return 'PIN must be 4 to 6 numeric digits (no spaces or letters).';
}

export function localizeScoreMessages(messages: readonly string[], locale: Locale): string[] {
  if (locale === 'es') return [...messages];
  return messages.map((msg) => {
    if (msg.includes('Para cerrar por objetivo') || msg.includes('al menos una pareja debe alcanzar')) {
      const targetMatch = /\((\d+)\s*pts\)/.exec(msg);
      const maxMatch = /máximo ingresado:\s*(\d+)\s*pts/.exec(msg);
      if (targetMatch && maxMatch) {
        return `To close by target score (${targetMatch[1]} pts), at least one pair must reach or exceed ${targetMatch[1]} points (entered highest: ${maxMatch[1]} pts). If time ran out, switch the end reason to "Time expired".`;
      }
      return 'To close by target score, at least one pair must reach or exceed the target score. If time ran out, switch the end reason to "Time expired".';
    }
    if (msg.includes('empatada') || (msg.includes('empate') && msg.includes('objetivo')) || msg.includes('finalizar 0-0')) {
      return 'A match ending by target score cannot end in a tie.';
    }
    if (msg.includes('ambas parejas') || msg.includes('no pueden alcanzar')) {
      return 'Both pairs cannot reach or exceed the target score in the same domino match.';
    }
    if (msg.includes('negativo') || msg.includes('entero')) {
      return 'Scores must be non-negative whole numbers.';
    }
    if (msg.includes('inusualmente alt')) {
      return 'Notice: score looks unusually high for a single domino match. Double check before confirming.';
    }
    return msg;
  });
}
