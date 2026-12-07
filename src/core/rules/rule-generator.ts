import type {
  CoreLocale,
  EarlyTerminationInfo,
  EliminationStagePlan,
  FixedPairsFormat,
  PairFormationMode,
  RoundPlanRecommendation,
  StructuredRuleSection,
  StructuredRulesDocument,
  TournamentConfig
} from '../domain/types.js';
import type { FixedPairsSchedule } from '../algorithms/fixed-pairs-scheduler.js';

function localizeStageNameCore(stageName: string, locale: CoreLocale): string {
  if (locale === 'es') return stageName;
  if (stageName === 'Clasificatoria 1') return 'Qualifying Round 1';
  if (stageName === 'Clasificatoria 2 (Corte)') return 'Qualifying Round 2 (Cut)';
  if (stageName === 'Cuartos de Final') return 'Quarterfinals';
  if (stageName === 'Semifinal') return 'Semifinals';
  if (stageName === 'Gran Final') return 'Grand Final';
  const cycleTurnMatch = /^Jornada (\d+) · Turno (\d+)$/.exec(stageName);
  if (cycleTurnMatch) return `Round ${cycleTurnMatch[1]} · Turn ${cycleTurnMatch[2]}`;
  const cycleMatch = /^Jornada (\d+)$/.exec(stageName);
  if (cycleMatch) return `Round ${cycleMatch[1]}`;
  const roundMatch = /^Ronda (\d+)$/.exec(stageName);
  if (roundMatch) return `Round ${roundMatch[1]}`;
  const topMatch = /^Eliminatoria Top (\d+)$/.exec(stageName);
  if (topMatch) return `Knockout Top ${topMatch[1]}`;
  return stageName;
}

export function generateTournamentRules(
  plan: RoundPlanRecommendation,
  config: TournamentConfig,
  eliminationStages: readonly EliminationStagePlan[] | null = null,
  locale: CoreLocale = 'es'
): StructuredRulesDocument {
  const { math } = plan;
  const roundDurationMinutes = Math.round(config.roundDurationSeconds / 60);
  const warningMinutesBeforeEnd = Math.round(config.warningBeforeEndSeconds / 60);
  const isElimination = config.format === 'qualifying_elimination' && eliminationStages !== null;

  if (locale === 'en') {
    const tablesLabel =
      math.tablesPerRound === 1
        ? '1 simultaneous table'
        : `${math.tablesPerRound} simultaneous tables`;

    const modalityTitle = isElimination
      ? 'Individual Rotating Pairs — Qualifying + Knockouts to the Final'
      : 'Individual Rotating Pairs — Fixed Rounds (Everyone Plays All Rounds)';

    const byeSummary = isElimination
      ? math.byesPerRound === 0
        ? 'There are zero byes in every stage: all tables are exact from Qualifying Round 1 through the Grand Final.'
        : `In Qualifying Round 1, ${math.byesPerRound} randomly selected ${
            math.byesPerRound === 1 ? 'player receives' : 'players receive'
          } a free pass to Qualifying Round 2; in Qualifying Round 2 they play obligatorily, and Round 2 ${
            math.byesPerRound === 1 ? 'bye is assigned' : `${math.byesPerRound} byes are assigned`
          } preferentially to Qualifying Round 1 winners so no Round 1 loser misses their second game. All knockout rounds are exact multiples of 4 with 0 byes.`
      : math.byesPerRound === 0
        ? 'Zero byes: because the roster is a multiple of 4, every player plays the exact same number of rounds.'
        : `${math.byesPerRound} players rotate fair byes each round due to the physical table cap.`;

    const stageSummary = isElimination
      ? eliminationStages
          .map(
            (s) =>
              `${localizeStageNameCore(s.stageName, 'en')} (${s.expectedParticipants}p, ${s.tablesCount} ${
                s.tablesCount === 1 ? 'table' : 'tables'
              })`
          )
          .join(' -> ')
      : '';

    const summary = isElimination
      ? `This tournament has ${math.participantCount} participants in ${modalityTitle}. ${plan.selectedRounds} rounds of ${roundDurationMinutes} minutes will be played (estimated total duration: ${plan.estimatedDurationMinutes} minutes): ${stageSummary}. ${byeSummary}`
      : `This tournament has ${math.participantCount} participants in ${modalityTitle}. ${tablesLabel} will run across ${plan.selectedRounds} rounds of ${roundDurationMinutes} minutes (estimated total duration: ${plan.estimatedDurationMinutes} minutes). ${byeSummary}`;

    const rankingItems = isElimination
      ? [
          'Qualifying cut (after Qualifying Round 2): top players advance by win rate ((Wins + 0.5 x Draws) / Games Played), match points, total wins, average point differential, and average points for.',
          'Knockout rounds (Quarterfinals / Semifinals): the winning pair at each table advances. In the rare case of a tie at time expiration, the pair with the higher prior cumulative ranking advances.',
          'Grand Final (1 single match of 4 finalists): the winning pair wins the Final, and the member of that pair with the stronger cumulative tournament record is crowned Individual Champion (their partner finishes Runner-up).'
        ]
      : [
          'Criterion 1: Match points (Win = 1, Time draw = 0.5, Loss = 0).',
          'Criterion 2: Most total wins.',
          'Criterion 3: Highest total point differential (Points For minus Points Against).',
          'Criterion 4: Most total points scored (Points For).',
          'Criterion 5: Head-to-head results as opponents (if played).',
          config.finalTieBreaker === 'playoff_match'
            ? 'Final tie-breaker at the top: if an exact tie persists, a short playoff match decides first place.'
            : 'Final tie-breaker at the top: if an exact tie persists, a shared championship is declared.'
        ];

    const schedulingItem = isElimination
      ? 'Per-stage pairing: partners rotate every round prioritizing first-time partners and competitively balanced tables (1st+4th vs 2nd+3rd).'
      : config.schedulingMode === 'hybrid_competitive'
        ? 'Hybrid pairing: each round is generated dynamically prioritizing new partners, opponent variety, and competitive balance in later rounds.'
        : 'Pre-built fixed schedule: all tables are generated before Round 1 prioritizing maximum partner and opponent variety.';

    const sections: StructuredRuleSection[] = [
      {
        id: 'format',
        title: '1. Format & Structure',
        items: isElimination
          ? [
              `Format: ${modalityTitle} (4 real players per table, 2 vs 2).`,
              `Scheduled stages: ${stageSummary}.`,
              schedulingItem
            ]
          : [
              `Format: ${modalityTitle} (4 real players per table, 2 vs 2).`,
              'No eliminations: every registered player competes through all scheduled rounds.',
              `Participants: ${math.participantCount}. Simultaneous tables: ${math.tablesPerRound}. Scheduled rounds: ${plan.selectedRounds}.`,
              schedulingItem
            ]
      },
      {
        id: 'scoring_and_time',
        title: '2. Round Timer & Scoring',
        items: [
          `Each match targets ${config.targetScore} points. Once a pair reaches or exceeds ${config.targetScore} points, their match ends immediately.`,
          `Full actual points scored by both pairs are recorded without capping at ${config.targetScore}.`,
          `Maximum round time: ${roundDurationMinutes} minutes, with an audiovisual warning ${warningMinutesBeforeEnd} minutes before the end and a final alarm on expiration.`,
          'When time expires, tables currently playing finish only the hand in progress and do not deal a new hand.',
          'Once that hand finishes, exact final scores are recorded: the higher score wins, and if tied in points, the match is officially recorded as a draw (no sudden death, no winner or loser).'
        ]
      },
      {
        id: 'byes_and_withdrawals',
        title: '3. Byes, Substitutes & Withdrawals',
        items: [
          byeSummary,
          'Ghost players or incomplete tables are never simulated.',
          'If a player must withdraw mid-tournament, the organizer can assign a substitute (preserving exact tables with zero byes) or record an administrative withdrawal recalculating future rounds only without altering past results.'
        ]
      },
      {
        id: 'ranking',
        title: '4. Standings & Champion Criteria',
        items: rankingItems
      },
      {
        id: 'integrity',
        title: '5. Integrity & Corrections',
        items: [
          'Match results are recorded by pair and credited individually to both members of the pair.',
          'Standings are always recomputed from scratch from confirmed match records.',
          'Any administrative score correction is recorded permanently in the tournament audit log.'
        ]
      }
    ];

    const mdLines: string[] = ['# Official Domino Tournament Rules', '', summary, ''];
    for (const section of sections) {
      mdLines.push(`## ${section.title}`, '');
      for (const item of section.items) {
        mdLines.push(`- ${item}`);
      }
      mdLines.push('');
    }

    return {
      version: '1.1.0',
      modality: 'individual_rotating_pairs',
      format: config.format,
      modalityTitle,
      summary,
      parameters: {
        format: config.format,
        participantCount: math.participantCount,
        tablesPerRound: math.tablesPerRound,
        byesPerRound: math.byesPerRound,
        plannedRounds: plan.selectedRounds,
        roundDurationMinutes,
        warningMinutesBeforeEnd,
        targetScore: config.targetScore,
        estimatedDurationMinutes: plan.estimatedDurationMinutes,
        equalGamesAchieved: plan.equalGamesAchieved,
        minGamesPerPlayer: plan.minGamesPerPlayer,
        maxGamesPerPlayer: plan.maxGamesPerPlayer,
        rankingMode: plan.rankingMode,
        schedulingMode: config.schedulingMode,
        tieResolutionRule: config.tieResolutionRule,
        finalTieBreaker: config.finalTieBreaker
      },
      sections,
      renderedMarkdown: mdLines.join('\n').trim()
    };
  }

  const tablesLabel =
    math.tablesPerRound === 1 ? '1 mesa simultánea' : `${math.tablesPerRound} mesas simultáneas`;

  const modalityTitle = isElimination
    ? 'Individual con parejas rotativas — Clasificatoria con eliminaciones hasta la Final'
    : 'Individual con parejas rotativas — Por rondas (todos juegan hasta el final)';

  const byeSummary = isElimination
    ? math.byesPerRound === 0
      ? 'No habrá descansos en ninguna fase: todas las mesas son exactas desde la Clasificatoria 1 hasta la Gran Final.'
      : `En la Clasificatoria 1 descansarán ${math.byesPerRound} ${
          math.byesPerRound === 1 ? 'jugador elegido' : 'jugadores elegidos'
        } al azar con pase libre a la Clasificatoria 2; en la Clasificatoria 2 juegan obligatoriamente y ${
          math.byesPerRound === 1 ? 'el descanso se asigna' : `los ${math.byesPerRound} descansos se asignan`
        } prioritariamente a ganadores de la Clasificatoria 1 para que ningún perdedor de Ronda 1 pierda su segunda oportunidad. A partir de las rondas eliminatorias el cuadro queda en múltiplo exacto de 4 sin ningún descanso.`
    : math.byesPerRound === 0
      ? 'No habrá descansos: al ser múltiplo de 4, todos los participantes juegan exactamente todas las rondas.'
      : `En cada ronda descansarán ${math.byesPerRound} jugadores de forma equilibrada por límite físico de mesas.`;

  const stageSummary = isElimination
    ? eliminationStages
        .map((s) => `${s.stageName} (${s.expectedParticipants} jug., ${s.tablesCount} ${s.tablesCount === 1 ? 'mesa' : 'mesas'})`)
        .join(' → ')
    : '';

  const summary = isElimination
    ? `Este torneo cuenta con ${math.participantCount} participantes en modalidad ${modalityTitle}. Se jugarán ${plan.selectedRounds} rondas de ${roundDurationMinutes} minutos (duración total estimada: ${plan.estimatedDurationMinutes} minutos): ${stageSummary}. ${byeSummary}`
    : `Este torneo cuenta con ${math.participantCount} participantes en modalidad ${modalityTitle}. Se organizarán ${tablesLabel} durante ${plan.selectedRounds} rondas de ${roundDurationMinutes} minutos (duración total estimada: ${plan.estimatedDurationMinutes} minutos). ${byeSummary}`;

  const rankingItems = isElimination
    ? [
        'Corte clasificatorio (al finalizar Clasificatoria 2): avanzan los mejores clasificados según porcentaje de efectividad ((Victorias + 0.5 × Empates) / Partidas jugadas), puntos de partida, victorias totales, diferencia promedio y puntos promedio a favor.',
        'Rondas eliminatorias (Cuartos / Semifinal): avanzan las parejas ganadoras de cada mesa. En caso excepcional de empate por tiempo en una mesa eliminatoria, avanza la pareja con mejor clasificación acumulada previa.',
        'Gran Final (1 sola partida de 4 jugadores): gana la Pareja Campeona de la Final y se corona Campeón Individual al integrante de la pareja ganadora con mejor rendimiento acumulado en el torneo (y su compañero queda como Subcampeón).'
      ]
    : [
        'Criterio 1: Puntos de partida (Victoria = 1, Empate por tiempo = 0.5, Derrota = 0).',
        'Criterio 2: Mayor número de victorias obtenidas.',
        'Criterio 3: Mayor diferencia total de puntos (Puntos a favor menos Puntos en contra).',
        'Criterio 4: Mayor cantidad total de puntos a favor.',
        'Criterio 5: Resultado en enfrentamientos directos como rivales (si existieron).',
        config.finalTieBreaker === 'playoff_match'
          ? 'Desempate final en la cima: si persiste igualdad exacta, se disputa una partida corta de desempate.'
          : 'Desempate final en la cima: si persiste igualdad exacta, se declara título compartido.'
      ];

  const schedulingItem = isElimination
    ? 'Emparejamiento por fase: en todas las fases se rotan parejas priorizando compañeros inéditos y mesas equilibradas competitivamente (1.º+4.º vs 2.º+3.º).'
    : config.schedulingMode === 'hybrid_competitive'
      ? 'Emparejamiento híbrido: los cruces de cada ronda se generan priorizando compañeros inéditos, variedad de rivales y equilibrio competitivo en rondas avanzadas.'
      : 'Calendario fijo previo: todas las mesas se generan antes de iniciar la Ronda 1 priorizando variedad de compañeros y rivales.';

  const sections: StructuredRuleSection[] = [
    {
      id: 'format',
      title: '1. Modalidad y estructura',
      items: isElimination
        ? [
            `Modalidad: ${modalityTitle} (4 jugadores reales por mesa, 2 contra 2).`,
            `Fases programadas: ${stageSummary}.`,
            schedulingItem
          ]
        : [
            `Modalidad: ${modalityTitle} (4 jugadores reales por mesa, 2 contra 2).`,
            'No existen eliminaciones deportivas: todos los inscritos permanecen en competencia hasta concluir las rondas programadas.',
            `Participantes: ${math.participantCount}. Mesas simultáneas: ${math.tablesPerRound}. Rondas programadas: ${plan.selectedRounds}.`,
            schedulingItem
          ]
    },
    {
      id: 'scoring_and_time',
      title: '2. Duración de rondas y puntuación',
      items: [
        `Cada partida tiene un objetivo de ${config.targetScore} puntos. Si una pareja alcanza o supera ${config.targetScore} puntos, su partida concluye inmediatamente.`,
        `Se registran los puntos reales completos obtenidos por cada pareja, sin recortar al límite de ${config.targetScore}.`,
        `Duración máxima de ronda: ${roundDurationMinutes} minutos, con aviso audiovisual cuando falten ${warningMinutesBeforeEnd} minutos y alarma al finalizar el tiempo.`,
        'Al agotarse el tiempo, las mesas en juego culminan únicamente la mano en curso y no inician una nueva mano.',
        'Finalizada la mano en curso tras agotarse el tiempo, se registran los puntos exactos tal como quedaron: gana la pareja con mayor puntuación y, si ambas quedan empatadas en puntos, la partida queda registrada como empate (sin muerte súbita ni ganador ni perdedor).'
      ]
    },
    {
      id: 'byes_and_withdrawals',
      title: '3. Descansos, sustitutos y retiros',
      items: [
        byeSummary,
        'Nunca se simulan jugadores ficticios ni mesas incompletas.',
        'Si un participante debe retirarse por causa de fuerza mayor, el organizador puede asignar un sustituto en su puesto (conservando las mesas exactas sin descansos) o registrar su retiro administrativo recalculando únicamente las rondas futuras sin alterar resultados previos.'
      ]
    },
    {
      id: 'ranking',
      title: '4. Criterios de clasificación y campeón',
      items: rankingItems
    },
    {
      id: 'integrity',
      title: '5. Integridad y correcciones',
      items: [
        'Los resultados se registran por pareja y se acreditan individualmente a cada uno de sus dos integrantes.',
        'La tabla de clasificación se recalcula siempre a partir de los resultados confirmados.',
        'Cualquier corrección administrativa posterior queda registrada en el historial de auditoría del torneo.'
      ]
    }
  ];

  const mdLines: string[] = ['# Reglamento Oficial del Torneo de Dominó', '', summary, ''];
  for (const section of sections) {
    mdLines.push(`## ${section.title}`, '');
    for (const item of section.items) {
      mdLines.push(`- ${item}`);
    }
    mdLines.push('');
  }

  return {
    version: '1.1.0',
    modality: 'individual_rotating_pairs',
    format: config.format,
    modalityTitle,
    summary,
    parameters: {
      format: config.format,
      participantCount: math.participantCount,
      tablesPerRound: math.tablesPerRound,
      byesPerRound: math.byesPerRound,
      plannedRounds: plan.selectedRounds,
      roundDurationMinutes,
      warningMinutesBeforeEnd,
      targetScore: config.targetScore,
      estimatedDurationMinutes: plan.estimatedDurationMinutes,
      equalGamesAchieved: plan.equalGamesAchieved,
      minGamesPerPlayer: plan.minGamesPerPlayer,
      maxGamesPerPlayer: plan.maxGamesPerPlayer,
      rankingMode: plan.rankingMode,
      schedulingMode: config.schedulingMode,
      tieResolutionRule: config.tieResolutionRule,
      finalTieBreaker: config.finalTieBreaker
    },
    sections,
    renderedMarkdown: mdLines.join('\n').trim()
  };
}

export function generateFixedPairsRules(input: {
  pairCount: number;
  pairFormationMode: PairFormationMode;
  fixedPairsFormat?: FixedPairsFormat;
  schedule: FixedPairsSchedule;
  config: TournamentConfig;
  locale?: CoreLocale;
  earlyTermination?: EarlyTerminationInfo | null;
}): StructuredRulesDocument {
  const locale = input.locale ?? 'es';
  const { pairCount, pairFormationMode, schedule, config } = input;
  const fixedPairsFormat: FixedPairsFormat = input.fixedPairsFormat ?? 'round_robin';
  const isSwiss = fixedPairsFormat === 'swiss';
  const roundDurationMinutes = Math.round(config.roundDurationSeconds / 60);
  const warningMinutesBeforeEnd = Math.round(config.warningBeforeEndSeconds / 60);
  const hasMultipleTurnsPerCycle = schedule.totalTurns > schedule.logicalRoundsCount;

  if (locale === 'en') {
    const modalityTitle = isSwiss
      ? 'Fixed Pairs — Swiss System (Score-Based Progressive Pairing)'
      : 'Fixed Pairs — Round Robin (Everyone Plays Every Other Pair)';
    const formationText =
      pairFormationMode === 'random_draw'
        ? 'Initial pairs were formed via reproducible seeded random draw and locked permanently before play.'
        : 'Fixed two-player pairs were pre-registered and locked permanently before play.';
    const byeText = isSwiss
      ? schedule.byesPerCycle === 0
        ? `Because there are ${pairCount} pairs (even count), every pair plays all ${schedule.logicalRoundsCount} Swiss rounds with zero byes.`
        : `Because there are ${pairCount} pairs (odd count), 1 pair rests per round prioritizing the lowest-ranked eligible pair with no prior bye (never assigning a second bye while 0-bye pairs remain). A bye grants +1 match point without counting as a played win or inventing score points.`
      : schedule.byesPerCycle === 0
        ? `Because there are ${pairCount} pairs (even count), every pair plays all ${schedule.logicalRoundsCount} matchdays with zero byes.`
        : `Because there are ${pairCount} pairs (odd count), 1 pair has a balanced scheduled bye on each of the ${schedule.logicalRoundsCount} matchdays so every pair finishes with the exact same number of games (${pairCount - 1}) and byes (1).`;
    const tablesText = hasMultipleTurnsPerCycle
      ? `Physical table cap is ${schedule.tablesPerTurn} simultaneous ${
          schedule.tablesPerTurn === 1 ? 'table' : 'tables'
        }, splitting matchdays into ${schedule.totalTurns} conflict-free turns.`
      : `${schedule.tablesPerTurn} simultaneous ${
          schedule.tablesPerTurn === 1 ? 'table runs' : 'tables run'
        } per matchday across ${schedule.logicalRoundsCount} rounds.`;

    const summary = isSwiss
      ? `This tournament features ${pairCount} fixed pairs (${pairCount * 2} players) in ${modalityTitle} over ${schedule.logicalRoundsCount} rounds (${schedule.totalTurns} turns of ${roundDurationMinutes} minutes, estimated duration: ${schedule.estimatedDurationMinutes} minutes). Round 1 uses a seeded draw; subsequent rounds are generated progressively by standings without repeating opponents.`
      : `This tournament features ${pairCount} fixed pairs (${pairCount * 2} players) in ${modalityTitle}. ${schedule.totalMatches} total matches (${pairCount} x (${pairCount} - 1) / 2) will be played across ${schedule.totalTurns} scheduled turns of ${roundDurationMinutes} minutes (estimated duration: ${schedule.estimatedDurationMinutes} minutes).`;

    const sections: StructuredRuleSection[] = [
      {
        id: 'format',
        title: isSwiss
          ? '1. Modality, Pair Formation & Progressive Swiss Format'
          : '1. Modality, Pair Formation & Round Robin',
        items: [
          `Modality: ${modalityTitle}. Partners stay together throughout the entire championship (2 vs 2 per table). Adapted sports rules for domino (not federation-certified).`,
          formationText,
          isSwiss
            ? `Progressive schedule: ${schedule.logicalRoundsCount} Swiss rounds; Round 1 by seeded draw and Rounds 2–${schedule.logicalRoundsCount} generated after each completed round pairing pairs with similar points and zero opponent repeats.`
            : `Total unique matchups: N x (N - 1) / 2 = ${schedule.totalMatches} matches (${pairCount - 1} matches per pair).`,
          tablesText
        ]
      },
      {
        id: 'scoring_and_time',
        title: '2. Round Timer & Scoring',
        items: [
          `Each match targets ${config.targetScore} points. Once a pair reaches or exceeds ${config.targetScore} points, their match ends immediately.`,
          `Actual points scored by both pairs are recorded without capping at ${config.targetScore}.`,
          `Maximum round/turn time: ${roundDurationMinutes} minutes, with an audiovisual warning ${warningMinutesBeforeEnd} minutes before expiration and a final alarm.`,
          'When time expires, tables finish only the hand in progress and record exact points: the higher score wins, or equal scores record an official draw (0.5 team points, no sudden death).'
        ]
      },
      {
        id: 'byes_and_fixed_teams',
        title: '3. Byes & Fixed Team Integrity',
        items: [
          byeText,
          'No pair ever plays two simultaneous matches, and duplicate matchups or ghost players are never generated.',
          isSwiss
            ? 'Fixed pairs cannot swap partners after confirmation. If a future round becomes mathematically impossible without repeating opponents, the tournament never fabricates rematches and can only be closed early with explicit organizer confirmation.'
            : 'Fixed pairs cannot swap partners after confirmation; all remaining matchups follow the locked schedule.',
          ...(input.earlyTermination
            ? [
                `Exceptional early termination recorded: closed after ${input.earlyTermination.completedLogicalRounds} of ${input.earlyTermination.plannedLogicalRounds} planned rounds (${input.earlyTermination.note}).`
              ]
            : [])
        ]
      },
      {
        id: 'ranking',
        title: '4. Team Standings & Tie-Breakers',
        items: isSwiss
          ? [
              'Competition unit is the fixed pair: Win = 1 point, Time Draw = 0.5 points, Loss = 0 points, Assigned Bye = 1 point (without counting as a played game or win).',
              'Tie-breaker 1: Highest team match points.',
              'Tie-breaker 2 (Opp): Adjusted Buchholz — sum of match points of all real opponents faced; if a pair rested on a bye, the bye adds the average match points of its real opponents so byes neither penalize nor inflate opponent strength.',
              'Tie-breaker 3: Highest total point differential (Points For minus Points Against).',
              'Tie-breaker 4: Highest total Points For.',
              config.finalTieBreaker === 'shared_title'
                ? 'Final rule if still tied at 1st place: never broken silently by ID or registration order — co-champion pairs are explicitly declared.'
                : 'Final rule if still tied at 1st place: never broken silently by ID or registration order — requires an extra playoff match or explicit co-champion declaration.'
            ]
          : [
              'Competition unit is the fixed pair: Win = 1 point, Time Draw = 0.5 points, Loss = 0 points.',
              'Tie-breaker 1: Highest team match points.',
              'Tie-breaker 2: Highest total point differential (Points For minus Points Against).',
              'Tie-breaker 3: Highest total Points For.',
              'Tie-breaker 4: Direct head-to-head match points among tied pairs.',
              config.finalTieBreaker === 'shared_title'
                ? 'Final rule if still tied at 1st place: never broken silently by ID or registration order — co-champion pairs are explicitly declared.'
                : 'Final rule if still tied at 1st place: never broken silently by ID or registration order — requires an extra playoff match or explicit co-champion declaration.'
            ]
      },
      {
        id: 'integrity',
        title: '5. Integrity & Audit Log',
        items: [
          'Team standings and the Champion Pair are recomputed from scratch from confirmed match results.',
          'Every score entry and administrative correction is permanently logged with reason and timestamp. Once the next Swiss round is generated, previous rounds lock to keep the schedule consistent.'
        ]
      }
    ];

    const mdLines: string[] = ['# Official Fixed Pairs Tournament Rules', '', summary, ''];
    for (const section of sections) {
      mdLines.push(`## ${section.title}`, '');
      for (const item of section.items) {
        mdLines.push(`- ${item}`);
      }
      mdLines.push('');
    }

    return {
      version: '1.2.0',
      modality: 'fixed_pairs',
      format: config.format,
      modalityTitle,
      summary,
      parameters: {
        format: config.format,
        fixedPairsFormat,
        participantCount: pairCount * 2,
        pairCount,
        pairFormationMode,
        totalMatches: schedule.totalMatches,
        logicalRoundsCount: schedule.logicalRoundsCount,
        tablesPerRound: schedule.tablesPerTurn,
        byesPerRound: schedule.byesPerCycle,
        plannedRounds: schedule.totalTurns,
        roundDurationMinutes,
        warningMinutesBeforeEnd,
        targetScore: config.targetScore,
        estimatedDurationMinutes: schedule.estimatedDurationMinutes,
        equalGamesAchieved: !isSwiss,
        minGamesPerPlayer: isSwiss
          ? Math.max(0, schedule.logicalRoundsCount - schedule.byesPerCycle)
          : pairCount - 1,
        maxGamesPerPlayer: isSwiss ? schedule.logicalRoundsCount : pairCount - 1,
        rankingMode: isSwiss && schedule.byesPerCycle > 0 ? 'unequal_games' : 'equal_games',
        schedulingMode: isSwiss ? 'hybrid_competitive' : 'fixed_schedule',
        tieResolutionRule: config.tieResolutionRule,
        finalTieBreaker: config.finalTieBreaker
      },
      sections,
      renderedMarkdown: mdLines.join('\n').trim()
    };
  }

  const modalityTitle = isSwiss
    ? 'Por parejas fijas — Sistema suizo'
    : 'Por parejas fijas — Todos contra todos';
  const formationText =
    pairFormationMode === 'random_draw'
      ? 'Las parejas se formaron mediante sorteo aleatorio reproducible por semilla y quedaron fijas antes de iniciar.'
      : 'Las parejas fijas fueron inscritas de forma predefinida y permanecen unidas durante todo el campeonato.';
  const byeText = isSwiss
    ? schedule.byesPerCycle === 0
      ? `Al ser ${pairCount} parejas (cantidad par), ninguna pareja descansa y todas disputan las ${schedule.logicalRoundsCount} jornadas completas.`
      : `Al ser ${pairCount} parejas (cantidad impar), descansa 1 pareja por jornada eligiendo entre las de menor puntuación que aún no hayan descansado (sin repetir descanso mientras existan elegibles con 0 descansos). El descanso otorga +1 punto de clasificación sin contarse como victoria jugada ni inventar tantos.`
    : schedule.byesPerCycle === 0
      ? `Al ser ${pairCount} parejas (cantidad par), ninguna pareja descansa y todas disputan las ${schedule.logicalRoundsCount} jornadas completas.`
      : `Al ser ${pairCount} parejas (cantidad impar), descansa 1 pareja por jornada de forma equilibrada: al final de las ${schedule.logicalRoundsCount} jornadas cada pareja juega exactamente ${pairCount - 1} partidas y descansa 1 sola vez.`;
  const tablesText = hasMultipleTurnsPerCycle
    ? `Por límite de ${schedule.tablesPerTurn} mesa(s) física(s) simultánea(s), las ${schedule.logicalRoundsCount} jornadas se dividen en ${schedule.totalTurns} turnos consecutivos sin cruces duplicados.`
    : `Se juegan ${schedule.tablesPerTurn} mesa(s) simultánea(s) por jornada durante ${schedule.logicalRoundsCount} jornadas.`;

  const summary = isSwiss
    ? `Este torneo reúne a ${pairCount} parejas fijas (${pairCount * 2} jugadores) en modalidad ${modalityTitle} a ${schedule.logicalRoundsCount} jornadas (${schedule.totalTurns} turnos de ${roundDurationMinutes} minutos; duración estimada: ${schedule.estimatedDurationMinutes} minutos). La Jornada 1 se sortea con semilla y las jornadas siguientes se generan progresivamente por puntuación sin repetir rivales.`
    : `Este torneo reúne a ${pairCount} parejas fijas (${pairCount * 2} jugadores) en modalidad ${modalityTitle}. Se disputarán exactamente ${schedule.totalMatches} enfrentamientos (${pairCount} × (${pairCount} − 1) / 2) en ${schedule.totalTurns} turnos de ${roundDurationMinutes} minutos (duración total estimada: ${schedule.estimatedDurationMinutes} minutos).`;

  const sections: StructuredRuleSection[] = [
    {
      id: 'format',
      title: isSwiss
        ? '1. Modalidad, formación de parejas y sistema suizo progresivo'
        : '1. Modalidad, formación de parejas y todos contra todos',
      items: [
        `Modalidad: ${modalityTitle}. Cada pareja es una unidad indivisible durante todo el campeonato (2 contra 2 por mesa). Reglas deportivas adaptadas al dominó sin certificación de federación.`,
        formationText,
        isSwiss
          ? `Calendario progresivo: ${schedule.logicalRoundsCount} jornadas; la Jornada 1 usa sorteo por semilla y las Jornadas 2–${schedule.logicalRoundsCount} se calculan al completar todos los turnos de la jornada vigente, emparejando por puntuación similar sin repetir rivales.`
          : `Cobertura completa: N × (N − 1) / 2 = ${schedule.totalMatches} enfrentamientos (${pairCount - 1} partidos por pareja, sin cruces repetidos).`,
        tablesText
      ]
    },
    {
      id: 'scoring_and_time',
      title: '2. Duración de turnos y puntuación',
      items: [
        `Cada enfrentamiento tiene un objetivo de ${config.targetScore} puntos. La primera pareja en alcanzar o superar ${config.targetScore} puntos gana inmediatamente la partida.`,
        `Se anotan los tantos reales completos de ambas parejas, sin recorte al límite de ${config.targetScore}.`,
        `Tiempo máximo de ronda/turno: ${roundDurationMinutes} minutos, con aviso audiovisual cuando falten ${warningMinutesBeforeEnd} minutos y alarma final al agotarse el tiempo.`,
        'Al agotarse el tiempo, las mesas activas terminan únicamente la mano en curso y registran los puntos exactos: gana quien tenga más puntos o queda empate oficial (0.5 puntos para cada pareja, sin muerte súbita).'
      ]
    },
    {
      id: 'byes_and_fixed_teams',
      title: '3. Descansos e integridad del calendario',
      items: [
        byeText,
        'Ninguna pareja juega dos partidos simultáneos ni enfrenta rivales imaginarios.',
        isSwiss
          ? 'Las parejas no cambian de compañero una vez iniciado el campeonato. Si una jornada futura resulta matemáticamente imposible sin repetir rivales, nunca se fabrican cruces repetidos y solo el organizador puede confirmar un cierre anticipado excepcional.'
          : 'Las parejas no cambian de compañero una vez iniciado el campeonato; el calendario confirmado permanece fijo y persistente.',
        ...(input.earlyTermination
          ? [
              `Finalización anticipada excepcional registrada: torneo cerrado tras ${input.earlyTermination.completedLogicalRounds} de ${input.earlyTermination.plannedLogicalRounds} jornadas previstas (${input.earlyTermination.note}).`
            ]
          : [])
      ]
    },
    {
      id: 'ranking',
      title: '4. Clasificación por pareja y desempates',
      items: isSwiss
        ? [
            'La unidad competitiva es la pareja: Victoria = 1 punto, Empate por tiempo = 0.5 puntos, Derrota = 0 puntos, Descanso asignado = 1 punto (sin contar como partida ganada ni inventar tantos).',
            'Criterio 1: Mayor cantidad de puntos de clasificación.',
            'Criterio 2 (Rivales / Buchholz ajustado): suma de los puntos de clasificación de los rivales reales enfrentados; si una pareja tuvo descanso, ese descanso suma el promedio de puntos de sus rivales reales para no penalizar ni premiar artificialmente el descanso.',
            'Criterio 3: Mayor diferencia de tantos (Tantos a favor menos Tantos en contra).',
            'Criterio 4: Mayor cantidad de tantos a favor.',
            config.finalTieBreaker === 'shared_title'
              ? 'Resolución final en la cima si persiste empate absoluto: nunca se decide por orden de inscripción ni sorteo oculto; se declara empate en el 1.º puesto (título compartido).'
              : 'Resolución final en la cima si persiste empate absoluto: nunca se decide por orden de inscripción ni sorteo oculto; se señala el empate explícito para partida extra de desempate o proclamación compartida.'
          ]
        : [
            'La unidad competitiva es la pareja: Victoria = 1 punto, Empate por tiempo = 0.5 puntos, Derrota = 0 puntos.',
            'Criterio 1: Mayor cantidad de puntos de clasificación.',
            'Criterio 2: Mayor diferencia de tantos (Tantos a favor menos Tantos en contra).',
            'Criterio 3: Mayor cantidad de tantos a favor.',
            'Criterio 4: Resultado en el enfrentamiento directo entre las parejas igualadas.',
            config.finalTieBreaker === 'shared_title'
              ? 'Resolución final en la cima si persiste empate absoluto: nunca se decide por orden de inscripción ni sorteo oculto; se declara empate en el 1.º puesto (título compartido).'
              : 'Resolución final en la cima si persiste empate absoluto: nunca se decide por orden de inscripción ni sorteo oculto; se señala el empate explícito para partida extra de desempate o proclamación compartida.'
          ]
    },
    {
      id: 'integrity',
      title: '5. Integridad y auditoría',
      items: [
        'La tabla por parejas y la Pareja Campeona se recalculan siempre desde cero a partir de los resultados confirmados.',
        'Toda carga o corrección administrativa de marcador queda guardada en el historial de auditoría del torneo. Una vez generada la siguiente jornada suiza, las jornadas anteriores quedan bloqueadas para preservar la consistencia del calendario.'
      ]
    }
  ];

  const mdLines: string[] = ['# Reglamento Oficial — Torneo por Parejas Fijas', '', summary, ''];
  for (const section of sections) {
    mdLines.push(`## ${section.title}`, '');
    for (const item of section.items) {
      mdLines.push(`- ${item}`);
    }
    mdLines.push('');
  }

  return {
    version: '1.2.0',
    modality: 'fixed_pairs',
    format: config.format,
    modalityTitle,
    summary,
    parameters: {
      format: config.format,
      fixedPairsFormat,
      participantCount: pairCount * 2,
      pairCount,
      pairFormationMode,
      totalMatches: schedule.totalMatches,
      logicalRoundsCount: schedule.logicalRoundsCount,
      tablesPerRound: schedule.tablesPerTurn,
      byesPerRound: schedule.byesPerCycle,
      plannedRounds: schedule.totalTurns,
      roundDurationMinutes,
      warningMinutesBeforeEnd,
      targetScore: config.targetScore,
      estimatedDurationMinutes: schedule.estimatedDurationMinutes,
      equalGamesAchieved: !isSwiss,
      minGamesPerPlayer: isSwiss
        ? Math.max(0, schedule.logicalRoundsCount - schedule.byesPerCycle)
        : pairCount - 1,
      maxGamesPerPlayer: isSwiss ? schedule.logicalRoundsCount : pairCount - 1,
      rankingMode: isSwiss && schedule.byesPerCycle > 0 ? 'unequal_games' : 'equal_games',
      schedulingMode: isSwiss ? 'hybrid_competitive' : 'fixed_schedule',
      tieResolutionRule: config.tieResolutionRule,
      finalTieBreaker: config.finalTieBreaker
    },
    sections,
    renderedMarkdown: mdLines.join('\n').trim()
  };
}
