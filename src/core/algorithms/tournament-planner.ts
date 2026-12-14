import { DomainValidationError } from '../domain/errors.js';
import type {
  CoreLocale,
  EliminationStagePlan,
  FixedPair,
  FixedPairsFormat,
  GeneratedRound,
  PairFormationMode,
  Participant,
  RankingMode,
  RoundPlanRecommendation,
  TournamentConfig,
  TournamentPlan
} from '../domain/types.js';
import {
  validateParticipants,
  validateSeed,
  validateTournamentConfig
} from '../domain/validation.js';
import { scheduleByes } from './bye-scheduler.js';
import {
  getAvailableTournamentFormats,
  planEliminationStages
} from './elimination-planner.js';
import {
  generateFixedPairsRoundRobinSchedule,
  getFixedPairsFormatAvailability
} from './fixed-pairs-scheduler.js';
import {
  generateFixedPairsSwissCycle,
  getSwissRoundsPlan
} from './fixed-pairs-swiss-scheduler.js';
import {
  generateIndividualSwissCycle,
  getIndividualSwissRoundsPlan
} from './individual-swiss-scheduler.js';
import { buildTournamentHistory, createEmptyHistory } from './history.js';
import { generateRound } from './matchmaking-engine.js';
import { computeParticipationMath, planRoundCount } from './round-count-planner.js';
import { generateFixedPairsRules, generateTournamentRules } from '../rules/rule-generator.js';

/**
 * Produces the complete pre-start tournament plan for BOTH approved formats (ADR-008):
 * 1. rounds_all_play: available ONLY when N is a multiple of 4 (0 byes, equal games for all).
 * 2. qualifying_elimination: available for ANY N >= 4 (2 qualifying rounds + exact multiple-of-4
 *    knockout stages down to a 1-match Grand Final of 4).
 */
export function planTournament(input: {
  participants: readonly Participant[];
  config: TournamentConfig;
  seed: string;
  overrideRounds?: number;
  locale?: CoreLocale;
}): TournamentPlan {
  const config = validateTournamentConfig(input.config);
  const participants = validateParticipants(input.participants);
  const seed = validateSeed(input.seed);
  const locale = input.locale ?? 'es';

  const active = participants
    .filter((p) => p.status === 'active')
    .sort((a, b) => a.number - b.number);

  const availableFormats = getAvailableTournamentFormats(active.length);

  if (config.format === 'rounds_all_play' && active.length % 4 !== 0) {
    const lowerMultiple = Math.floor(active.length / 4) * 4;
    const upperMultiple = lowerMultiple + 4;
    throw new DomainValidationError(
      `La modalidad "Por rondas" solo está disponible para múltiplos de 4 (sobran ${
        active.length - lowerMultiple
      } para ${lowerMultiple} o faltan ${upperMultiple - active.length} para ${upperMultiple}).`
    );
  }

  if (config.format === 'individual_swiss') {
    const swissRange = getIndividualSwissRoundsPlan(active.length);
    const selectedLogicalRounds =
      input.overrideRounds !== undefined &&
      Number.isInteger(input.overrideRounds) &&
      input.overrideRounds >= swissRange.minRounds &&
      input.overrideRounds <= swissRange.maxRounds
        ? input.overrideRounds
        : swissRange.recommendedRounds;

    const cycle1 = generateIndividualSwissCycle({
      participants: active,
      completedRounds: [],
      cycleNumber: 1,
      totalLogicalRounds: selectedLogicalRounds,
      maxPhysicalTables: config.maxPhysicalTables,
      seed,
      startingSequentialRoundNumber: 1
    });

    const turnsPerCycle = cycle1.rounds.length;
    const totalTurns = selectedLogicalRounds * turnsPerCycle;
    const tablesPerCycle = Math.floor(active.length / 4);
    const totalMatches = selectedLogicalRounds * tablesPerCycle;
    const minutesPerTurn = Math.round(config.roundDurationSeconds / 60);
    const estimatedDurationMinutes =
      totalTurns * minutesPerTurn +
      Math.max(0, totalTurns - 1) * config.transitionMinutesBetweenRounds;

    const firstRoundPreview = cycle1.rounds[0]!;
    const math = computeParticipationMath(active.length, config.maxPhysicalTables);
    const minGamesPerPlayer = Math.max(0, selectedLogicalRounds - cycle1.byesInCycle);

    const plannedByesByRound: Record<number, string[]> = {};
    for (const round of cycle1.rounds) {
      plannedByesByRound[round.roundNumber] = [...round.byes];
    }

    const syntheticRoundPlan: RoundPlanRecommendation = {
      math: {
        ...math,
        tablesPerRound: cycle1.tablesPerTurn,
        activePerRound: firstRoundPreview.matches.length * 4,
        byesPerRound: cycle1.byesInCycle
      },
      recommendedRounds: swissRange.recommendedRounds * turnsPerCycle,
      selectedRounds: totalTurns,
      equalGamesAchieved: cycle1.byesInCycle === 0,
      minGamesPerPlayer,
      maxGamesPerPlayer: selectedLogicalRounds,
      minByesPerPlayer: 0,
      maxByesPerPlayer: cycle1.byesInCycle > 0 ? 1 : 0,
      rankingMode: cycle1.byesInCycle > 0 ? 'unequal_games' : 'equal_games',
      estimatedDurationMinutes,
      candidates: [],
      explanations: [
        `Modalidad seleccionada: Método suizo individual (${active.length} jugadores, ${selectedLogicalRounds} jornadas en ${totalTurns} turnos, sin repetir compañeros).`
      ],
      warnings: [
        ...(cycle1.byesInCycle > 0
          ? [
              `Con ${active.length} jugadores descansan ${cycle1.byesInCycle} jugador(es) por jornada (+1 pt) rotando equitativamente sin repetir.`
            ]
          : []),
        ...(turnsPerCycle > 1
          ? [
              `Límite físico de ${cycle1.tablesPerTurn} mesa(s): cada jornada se divide en ${turnsPerCycle} turnos consecutivos (${totalTurns} turnos totales).`
            ]
          : [])
      ]
    };

    const rulesDocument = generateTournamentRules(syntheticRoundPlan, config, null, locale, {
      logicalRoundsCount: selectedLogicalRounds,
      totalMatches
    });

    return {
      seed,
      format: 'individual_swiss',
      config: { ...config, schedulingMode: 'hybrid_competitive' },
      availableFormats,
      swissRoundsRange: {
        min: swissRange.minRounds,
        max: swissRange.maxRounds,
        recommended: swissRange.recommendedRounds
      },
      totalMatches,
      logicalRoundsCount: selectedLogicalRounds,
      scheduledRounds: cycle1.rounds,
      participantCount: active.length,
      tablesPerRound: cycle1.tablesPerTurn,
      activePerRound: firstRoundPreview.matches.length * 4,
      byesPerRound: cycle1.byesInCycle,
      recommendedRounds: swissRange.recommendedRounds * turnsPerCycle,
      selectedRounds: totalTurns,
      equalGamesAchieved: cycle1.byesInCycle === 0,
      minGamesPerPlayer,
      maxGamesPerPlayer: selectedLogicalRounds,
      minByesPerPlayer: 0,
      maxByesPerPlayer: cycle1.byesInCycle > 0 ? 1 : 0,
      rankingMode: cycle1.byesInCycle > 0 ? 'unequal_games' : 'equal_games',
      estimatedDurationMinutes,
      eliminationStages: null,
      plannedByesByRound,
      firstRoundPreview,
      fixedSchedulePreview: null,
      rulesDocument,
      explanations: syntheticRoundPlan.explanations,
      warnings: syntheticRoundPlan.warnings
    };
  }

  if (config.format === 'qualifying_elimination') {
    const stages: EliminationStagePlan[] = planEliminationStages(active.length, config);
    const math = computeParticipationMath(active.length, config.maxPhysicalTables);
    const qualifyingRoundsCount = stages.filter((s) => s.phase === 'qualifying').length;
    const plannedRounds = stages.length;

    const plannedByesByRound = scheduleByes(
      active,
      qualifyingRoundsCount,
      config.maxPhysicalTables,
      seed
    );
    // Elimination and Final rounds have 0 byes (exact multiples of 4)
    for (const stage of stages) {
      if (stage.phase !== 'qualifying') {
        plannedByesByRound[stage.roundNumber] = [];
      }
    }

    const firstRoundPreviewBase = generateRound({
      roundNumber: 1,
      activeParticipants: active,
      plannedByes: plannedByesByRound[1] ?? [],
      futurePlannedByesByRound: plannedByesByRound,
      history: createEmptyHistory(active),
      standings: [],
      config,
      seed
    });

    const firstRoundPreview: GeneratedRound = {
      ...firstRoundPreviewBase,
      phase: stages[0]!.phase,
      stageName: stages[0]!.stageName
    };

    const minutesPerRound = Math.round(config.roundDurationSeconds / 60);
    const estimatedDurationMinutes =
      plannedRounds * minutesPerRound +
      Math.max(0, plannedRounds - 1) * config.transitionMinutesBetweenRounds;

    const equalGamesInQualifying = math.byesPerRound === 0;
    const rankingMode: RankingMode = equalGamesInQualifying ? 'equal_games' : 'unequal_games';

    const stageChainText = stages
      .map((s) => `${s.stageName} (${s.expectedParticipants} jug., ${s.tablesCount} ${s.tablesCount === 1 ? 'mesa' : 'mesas'})`)
      .join(' → ');

    const explanations: string[] = [
      `Modalidad seleccionada: Clasificatoria con eliminaciones hasta la Final (${plannedRounds} rondas, ~${estimatedDurationMinutes} min).`,
      `Estructura de fases: ${stageChainText}.`,
      math.byesPerRound === 0
        ? `Con ${active.length} jugadores se forman ${math.tablesPerRound} mesas exactas sin descansos en todas las fases.`
        : `En Ronda 1 descansan ${math.byesPerRound} ${
            math.byesPerRound === 1 ? 'jugador elegido' : 'jugadores elegidos'
          } al azar con pase libre a Ronda 2; en Ronda 2 juegan obligatoriamente y los descansos de Ronda 2 se asignan prioritariamente a ganadores de Ronda 1 para no dejar sin segunda partida a quienes perdieron en Ronda 1 antes del corte a ${
            stages[2]!.expectedParticipants
          } jugadores. A partir de esa fase todas las mesas son exactas sin descansos.`,
      'La Gran Final se decide en 1 sola partida de 4 finalistas: se proclama la Pareja Ganadora de la Final y el Campeón Individual entre sus dos integrantes según rendimiento acumulado.'
    ];

    const warnings: string[] = [];
    if (math.maxPossibleTables > math.tablesPerRound) {
      warnings.push(
        `Existe un límite físico de ${math.tablesPerRound} mesas configurado para la clasificatoria.`
      );
    }

    const syntheticRoundPlan: RoundPlanRecommendation = {
      math,
      recommendedRounds: plannedRounds,
      selectedRounds: plannedRounds,
      equalGamesAchieved: equalGamesInQualifying,
      minGamesPerPlayer: equalGamesInQualifying ? qualifyingRoundsCount : qualifyingRoundsCount - 1,
      maxGamesPerPlayer: plannedRounds,
      minByesPerPlayer: 0,
      maxByesPerPlayer: equalGamesInQualifying ? 0 : 1,
      rankingMode,
      estimatedDurationMinutes,
      candidates: [],
      explanations,
      warnings
    };

    const rulesDocument = generateTournamentRules(syntheticRoundPlan, config, stages, locale);

    return {
      seed,
      format: 'qualifying_elimination',
      config,
      availableFormats,
      participantCount: active.length,
      tablesPerRound: math.tablesPerRound,
      activePerRound: math.activePerRound,
      byesPerRound: math.byesPerRound,
      recommendedRounds: plannedRounds,
      selectedRounds: plannedRounds,
      equalGamesAchieved: equalGamesInQualifying,
      minGamesPerPlayer: syntheticRoundPlan.minGamesPerPlayer,
      maxGamesPerPlayer: plannedRounds,
      minByesPerPlayer: 0,
      maxByesPerPlayer: equalGamesInQualifying ? 0 : 1,
      rankingMode,
      estimatedDurationMinutes,
      eliminationStages: stages,
      plannedByesByRound,
      firstRoundPreview,
      fixedSchedulePreview: null, // Elimination rounds depend dynamically on who advances
      rulesDocument,
      explanations,
      warnings
    };
  }

  // Format: rounds_all_play (N is strictly a multiple of 4 -> 0 byes unless physical table cap)
  const roundPlan = planRoundCount(active.length, config, input.overrideRounds);
  const plannedByesByRound = scheduleByes(
    active,
    roundPlan.selectedRounds,
    config.maxPhysicalTables,
    seed
  );

  const firstRoundPreviewBase = generateRound({
    roundNumber: 1,
    activeParticipants: active,
    plannedByes: plannedByesByRound[1] ?? [],
    futurePlannedByesByRound: plannedByesByRound,
    history: createEmptyHistory(active),
    standings: [],
    config,
    seed
  });

  const firstRoundPreview: GeneratedRound = {
    ...firstRoundPreviewBase,
    phase: 'regular',
    stageName: 'Ronda 1'
  };

  let fixedSchedulePreview: GeneratedRound[] | null = null;
  if (config.schedulingMode === 'fixed_schedule') {
    const generatedRounds: GeneratedRound[] = [firstRoundPreview];
    for (let r = 2; r <= roundPlan.selectedRounds; r++) {
      const history = buildTournamentHistory(active, generatedRounds);
      const nextRound = generateRound({
        roundNumber: r,
        activeParticipants: active,
        plannedByes: plannedByesByRound[r] ?? [],
        futurePlannedByesByRound: plannedByesByRound,
        history,
        standings: [],
        config,
        seed
      });
      generatedRounds.push({
        ...nextRound,
        phase: 'regular',
        stageName: `Ronda ${r}`
      });
    }
    fixedSchedulePreview = generatedRounds;
  }

  const rulesDocument = generateTournamentRules(roundPlan, config, null, locale);

  return {
    seed,
    format: 'rounds_all_play',
    config,
    availableFormats,
    participantCount: roundPlan.math.participantCount,
    tablesPerRound: roundPlan.math.tablesPerRound,
    activePerRound: roundPlan.math.activePerRound,
    byesPerRound: roundPlan.math.byesPerRound,
    recommendedRounds: roundPlan.recommendedRounds,
    selectedRounds: roundPlan.selectedRounds,
    equalGamesAchieved: roundPlan.equalGamesAchieved,
    minGamesPerPlayer: roundPlan.minGamesPerPlayer,
    maxGamesPerPlayer: roundPlan.maxGamesPerPlayer,
    minByesPerPlayer: roundPlan.minByesPerPlayer,
    maxByesPerPlayer: roundPlan.maxByesPerPlayer,
    rankingMode: roundPlan.rankingMode,
    estimatedDurationMinutes: roundPlan.estimatedDurationMinutes,
    eliminationStages: null,
    plannedByesByRound,
    firstRoundPreview,
    fixedSchedulePreview,
    rulesDocument,
    explanations: roundPlan.explanations,
    warnings: roundPlan.warnings
  };
}

/**
 * Produces the complete pre-start plan for Fixed Pairs (Round Robin or progressive Swiss).
 */
export function planFixedPairsTournament(input: {
  pairs: readonly FixedPair[];
  pairFormationMode: PairFormationMode;
  fixedPairsFormat?: FixedPairsFormat;
  overrideRounds?: number | null;
  participants?: readonly Participant[];
  config: TournamentConfig;
  seed: string;
  locale?: CoreLocale;
}): TournamentPlan {
  const requestedFormat: FixedPairsFormat =
    input.fixedPairsFormat === 'swiss' ? 'swiss' : 'round_robin';
  const config = validateTournamentConfig({
    ...input.config,
    format: 'rounds_all_play',
    schedulingMode: requestedFormat === 'swiss' ? 'hybrid_competitive' : 'fixed_schedule'
  });
  const seed = validateSeed(input.seed);
  const locale = input.locale ?? 'es';
  const activePairs = input.pairs
    .filter((p) => p.status === 'active')
    .sort((a, b) => a.number - b.number);

  const swissRangeRaw = activePairs.length >= 4 ? getSwissRoundsPlan(activePairs.length) : null;

  if (requestedFormat === 'swiss') {
    if (!swissRangeRaw) {
      throw new DomainValidationError(
        `El sistema suizo requiere al menos 4 parejas fijas activas (actuales: ${activePairs.length}).`
      );
    }

    const selectedLogicalRounds =
      input.overrideRounds !== undefined &&
      input.overrideRounds !== null &&
      Number.isInteger(input.overrideRounds) &&
      input.overrideRounds >= swissRangeRaw.minRounds &&
      input.overrideRounds <= swissRangeRaw.maxRounds
        ? input.overrideRounds
        : swissRangeRaw.recommendedRounds;

    const fallbackParticipants: Participant[] =
      input.participants && input.participants.length > 0
        ? [...input.participants]
        : activePairs.flatMap((pair, idx) => {
            const parts = pair.displayName.split('/').map((s) => s.trim());
            return [
              {
                id: pair.playerIds[0],
                playerId: pair.playerIds[0],
                number: idx * 2 + 1,
                displayName: parts[0] || pair.playerIds[0],
                status: 'active' as const,
                withdrawnAfterRound: null
              },
              {
                id: pair.playerIds[1],
                playerId: pair.playerIds[1],
                number: idx * 2 + 2,
                displayName: parts[1] || pair.playerIds[1],
                status: 'active' as const,
                withdrawnAfterRound: null
              }
            ];
          });

    const cycle1 = generateFixedPairsSwissCycle({
      pairs: activePairs,
      participants: fallbackParticipants,
      completedRounds: [],
      cycleNumber: 1,
      totalLogicalRounds: selectedLogicalRounds,
      maxPhysicalTables: config.maxPhysicalTables,
      seed,
      startingSequentialRoundNumber: 1
    });

    const turnsPerCycle = cycle1.rounds.length;
    const totalTurns = selectedLogicalRounds * turnsPerCycle;
    const matchesPerCycle = Math.floor(activePairs.length / 2);
    const totalMatches = selectedLogicalRounds * matchesPerCycle;
    const minutesPerTurn = Math.round(config.roundDurationSeconds / 60);
    const estimatedDurationMinutes =
      totalTurns * minutesPerTurn +
      Math.max(0, totalTurns - 1) * config.transitionMinutesBetweenRounds;

    const summarySchedule = {
      pairCount: activePairs.length,
      totalMatches,
      logicalRoundsCount: selectedLogicalRounds,
      totalTurns,
      tablesPerTurn: cycle1.tablesPerTurn,
      byesPerCycle: cycle1.byesInCycle,
      estimatedDurationMinutes,
      rounds: cycle1.rounds
    };

    const rulesDocument = generateFixedPairsRules({
      pairCount: activePairs.length,
      pairFormationMode: input.pairFormationMode,
      fixedPairsFormat: 'swiss',
      schedule: summarySchedule,
      config,
      locale
    });

    const plannedByesByRound: Record<number, string[]> = {};
    for (const round of cycle1.rounds) {
      plannedByesByRound[round.roundNumber] = [...round.byes];
    }

    const warnings: string[] = [];
    if (cycle1.byesInCycle > 0) {
      warnings.push(
        `Cantidad impar (${activePairs.length} parejas): 1 pareja descansa por jornada (+1 pt) priorizando menor puntuación sin repetir descanso.`
      );
    }
    if (turnsPerCycle > 1) {
      warnings.push(
        `Límite físico de ${cycle1.tablesPerTurn} mesa(s): cada jornada se dividirá en ${turnsPerCycle} turnos consecutivos (${totalTurns} turnos en total).`
      );
    }

    const firstRoundPreview = cycle1.rounds[0]!;
    return {
      seed,
      modality: 'fixed_pairs',
      pairFormationMode: input.pairFormationMode,
      fixedPairsFormat: 'swiss',
      fixedPairsFormats: getFixedPairsFormatAvailability(activePairs.length),
      swissRoundsRange: {
        min: swissRangeRaw.minRounds,
        max: swissRangeRaw.maxRounds,
        recommended: swissRangeRaw.recommendedRounds
      },
      fixedPairs: activePairs,
      totalMatches,
      logicalRoundsCount: selectedLogicalRounds,
      fixedPairsSchedule: cycle1.rounds,
      format: 'rounds_all_play',
      config,
      availableFormats: getAvailableTournamentFormats(Math.max(4, activePairs.length * 2)),
      participantCount: activePairs.length * 2,
      tablesPerRound: cycle1.tablesPerTurn,
      activePerRound: firstRoundPreview.matches.length * 4,
      byesPerRound: cycle1.byesInCycle * 2,
      recommendedRounds: swissRangeRaw.recommendedRounds * turnsPerCycle,
      selectedRounds: totalTurns,
      equalGamesAchieved: cycle1.byesInCycle === 0,
      minGamesPerPlayer: Math.max(0, selectedLogicalRounds - cycle1.byesInCycle),
      maxGamesPerPlayer: selectedLogicalRounds,
      minByesPerPlayer: 0,
      maxByesPerPlayer: cycle1.byesInCycle > 0 ? 1 : 0,
      rankingMode: cycle1.byesInCycle > 0 ? 'unequal_games' : 'equal_games',
      estimatedDurationMinutes,
      eliminationStages: null,
      plannedByesByRound,
      firstRoundPreview,
      fixedSchedulePreview: null,
      rulesDocument,
      explanations: [
        `Modalidad seleccionada: Parejas fijas — Sistema suizo (${activePairs.length} parejas, ${selectedLogicalRounds} jornadas en ${totalTurns} turnos).`
      ],
      warnings
    };
  }

  const schedule = generateFixedPairsRoundRobinSchedule({
    pairs: activePairs,
    maxPhysicalTables: config.maxPhysicalTables,
    seed,
    roundDurationSeconds: config.roundDurationSeconds,
    transitionMinutesBetweenRounds: config.transitionMinutesBetweenRounds
  });

  const plannedByesByRound: Record<number, string[]> = {};
  for (const round of schedule.rounds) {
    plannedByesByRound[round.roundNumber] = [...round.byes];
  }

  const rulesDocument = generateFixedPairsRules({
    pairCount: schedule.pairCount,
    pairFormationMode: input.pairFormationMode,
    fixedPairsFormat: 'round_robin',
    schedule,
    config,
    locale
  });

  const warnings: string[] = [];
  if (schedule.byesPerCycle > 0) {
    warnings.push(
      `Cantidad impar (${schedule.pairCount} parejas): cada pareja descansa exactamente 1 jornada de forma equilibrada.`
    );
  }
  if (schedule.totalTurns > schedule.logicalRoundsCount) {
    warnings.push(
      `Límite físico de ${schedule.tablesPerTurn} mesa(s): las ${schedule.logicalRoundsCount} jornadas se repartirán en ${schedule.totalTurns} turnos consecutivos.`
    );
  }

  const explanations: string[] = [
    `Modalidad seleccionada: Parejas fijas — Todos contra todos (${schedule.pairCount} parejas, ${schedule.totalMatches} enfrentamientos en ${schedule.totalTurns} turnos).`
  ];

  const firstRoundPreview = schedule.rounds[0]!;

  return {
    seed,
    modality: 'fixed_pairs',
    pairFormationMode: input.pairFormationMode,
    fixedPairsFormat: 'round_robin',
    fixedPairsFormats: getFixedPairsFormatAvailability(activePairs.length),
    ...(swissRangeRaw
      ? {
          swissRoundsRange: {
            min: swissRangeRaw.minRounds,
            max: swissRangeRaw.maxRounds,
            recommended: swissRangeRaw.recommendedRounds
          }
        }
      : {}),
    fixedPairs: activePairs,
    totalMatches: schedule.totalMatches,
    logicalRoundsCount: schedule.logicalRoundsCount,
    fixedPairsSchedule: schedule.rounds,
    format: 'rounds_all_play',
    config,
    availableFormats: getAvailableTournamentFormats(Math.max(4, activePairs.length * 2)),
    participantCount: activePairs.length * 2,
    tablesPerRound: schedule.tablesPerTurn,
    activePerRound: firstRoundPreview.matches.length * 4,
    byesPerRound: schedule.byesPerCycle * 2,
    recommendedRounds: schedule.totalTurns,
    selectedRounds: schedule.totalTurns,
    equalGamesAchieved: true,
    minGamesPerPlayer: schedule.pairCount - 1,
    maxGamesPerPlayer: schedule.pairCount - 1,
    minByesPerPlayer: schedule.byesPerCycle,
    maxByesPerPlayer: schedule.byesPerCycle,
    rankingMode: 'equal_games',
    estimatedDurationMinutes: schedule.estimatedDurationMinutes,
    eliminationStages: null,
    plannedByesByRound,
    firstRoundPreview,
    fixedSchedulePreview: schedule.rounds,
    rulesDocument,
    explanations,
    warnings
  };
}
