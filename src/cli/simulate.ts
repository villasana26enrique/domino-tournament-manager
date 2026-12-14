import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  DEFAULT_TOURNAMENT_CONFIG,
  calculateFixedPairStandings,
  calculateIndividualSwissStandings,
  generateFixedPairsSwissCycle,
  generateIndividualSwissCycle,
  makePairKey,
  simulateTournament,
  type CompletedRound,
  type FixedPair,
  type Participant,
  type RoundPlanningMode,
  type SchedulingMode,
  type SimulationReport,
  type TournamentFormat
} from '../core/index.js';
import { generateTableSheetsPdf } from '../infrastructure/pdf-exporter.js';

const STANDARD_MATRIX_SIZES = [4, 5, 6, 7, 8, 10, 12, 15, 16, 20, 24, 25, 30, 40];

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = 'true';
      }
    }
  }
  return args;
}

function writeJsonReport(outPath: string, data: unknown): void {
  const fullPath = resolve(outPath);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log(`JSON exportado en: ${fullPath}`);
}

function resolveFormatArg(formatArg: string | undefined, players: number): TournamentFormat {
  if (!formatArg || formatArg === 'auto') {
    return players % 4 === 0 ? 'rounds_all_play' : 'qualifying_elimination';
  }
  return formatArg as TournamentFormat;
}

function printSingleSummary(report: SimulationReport): void {
  console.log('=== Resumen de Simulación ===');
  console.log(`Formato: ${report.format} | Participantes: ${report.participantCount} | Rondas: ${report.plannedRounds}`);
  console.log(`Mesas iniciales: ${report.tablesPerRound} | Descansos R1: ${report.byesPerRound} | Modo ranking: ${report.rankingMode}`);
  console.log(`Semilla: ${report.seed} | Modo cruces: ${report.config.schedulingMode}`);
  if (report.stages) {
    console.log(
      `Fases: ${report.stages.map((s) => `${s.stageName} (${s.expectedParticipants})`).join(' -> ')}`
    );
  }
  console.log(`Repeticiones de compañero (exceso): ${report.summary.repeatedPartners.totalExcessRepeats} (máx veces juntos: ${report.summary.repeatedPartners.maxPairCount})`);
  console.log(`Repeticiones de rival (exceso): ${report.summary.repeatedOpponents.totalExcessRepeats} (máx veces rivales: ${report.summary.repeatedOpponents.maxOpponentCount})`);
  console.log(`Descansos consecutivos: ${report.summary.consecutiveByesCount} | Violaciones: ${report.constraintViolations.length}`);

  if (report.finalChampion) {
    const { individualChampion, winningPair, finalMatch } = report.finalChampion;
    console.log(
      `Gran Final (${finalMatch.pairAScore}-${finalMatch.pairBScore}): Pareja Ganadora [${winningPair[0].displayName} & ${winningPair[1].displayName}]`
    );
    console.log(
      `Campeón Individual: ${individualChampion.displayName} (${individualChampion.wins}V-${individualChampion.draws}E-${individualChampion.losses}D, dif ${individualChampion.pointDiff >= 0 ? '+' : ''}${individualChampion.pointDiff})`
    );
  } else if (report.finalStandings[0]) {
    const champion = report.finalStandings[0];
    console.log(
      `Campeón: ${champion.displayName} (${champion.wins}V-${champion.draws}E-${champion.losses}D, ${(champion.winRate * 100).toFixed(1)}%, dif ${champion.pointDiff >= 0 ? '+' : ''}${champion.pointDiff})`
    );
  }
  console.log(`Tiempo ejecución: ${report.executionTimeMs} ms`);
}

function runSingle(args: Record<string, string>): void {
  const players = Number(args.players ?? '25');
  const seed = args.seed ?? 'seed-42';
  const format = resolveFormatArg(args.format, players);
  const mode = (args.mode ?? DEFAULT_TOURNAMENT_CONFIG.schedulingMode) as SchedulingMode;
  const planningMode = (args.planning ?? DEFAULT_TOURNAMENT_CONFIG.roundPlanningMode) as RoundPlanningMode;
  const maxTables = args.maxTables ? Number(args.maxTables) : null;
  const overrideRounds =
    args.rounds && args.rounds !== 'auto' ? Number(args.rounds) : undefined;

  const report = simulateTournament({
    participantCount: players,
    seed,
    config: {
      format,
      schedulingMode: mode,
      roundPlanningMode: planningMode,
      maxPhysicalTables: maxTables
    },
    ...(overrideRounds !== undefined ? { overrideRounds } : {})
  });

  printSingleSummary(report);
  if (args.out) {
    writeJsonReport(args.out, report);
  }
  if (report.constraintViolations.length > 0) {
    console.error('VIOLACIONES DETECTADAS:', JSON.stringify(report.constraintViolations, null, 2));
    process.exitCode = 1;
  }
}

function runMatrix(args: Record<string, string>): void {
  const sizes = args.sizes
    ? args.sizes.split(',').map((s) => Number(s.trim()))
    : STANDARD_MATRIX_SIZES;
  const seeds = args.seeds
    ? args.seeds.split(',').map((s) => s.trim())
    : ['audit-1', 'audit-2', 'audit-3'];
  const mode = (args.mode ?? 'hybrid_competitive') as SchedulingMode;

  const rows: Array<{
    players: number;
    format: TournamentFormat;
    seed: string;
    rounds: number;
    tablesR1: number;
    byesR1: number;
    partnerRepeats: number;
    opponentRepeats: number;
    consecutiveByes: number;
    violations: number;
    timeMs: number;
  }> = [];

  let totalViolations = 0;

  for (const players of sizes) {
    const formatsToRun: TournamentFormat[] =
      args.format && args.format !== 'auto'
        ? [args.format as TournamentFormat]
        : players % 4 === 0
          ? ['rounds_all_play', 'qualifying_elimination']
          : ['qualifying_elimination'];

    for (const format of formatsToRun) {
      for (const seed of seeds) {
        const report = simulateTournament({
          participantCount: players,
          seed,
          config: { format, schedulingMode: mode }
        });

        totalViolations += report.constraintViolations.length;
        rows.push({
          players,
          format,
          seed,
          rounds: report.plannedRounds,
          tablesR1: report.tablesPerRound,
          byesR1: report.byesPerRound,
          partnerRepeats: report.summary.repeatedPartners.totalExcessRepeats,
          opponentRepeats: report.summary.repeatedOpponents.totalExcessRepeats,
          consecutiveByes: report.summary.consecutiveByesCount,
          violations: report.constraintViolations.length,
          timeMs: report.executionTimeMs
        });
      }
    }
  }

  console.log(`=== Auditoría de Matriz (${rows.length} torneos simulados, modo: ${mode}) ===`);
  console.table(rows);
  console.log(`Total de violaciones de restricciones: ${totalViolations}`);

  if (args.out) {
    writeJsonReport(args.out, {
      generatedAt: new Date().toISOString(),
      mode,
      totalRuns: rows.length,
      totalViolations,
      runs: rows
    });
  }

  if (totalViolations > 0) {
    process.exitCode = 1;
  }
}

function runVerifyDeterminism(args: Record<string, string>): void {
  const players = Number(args.players ?? '25');
  const seed = args.seed ?? 'determinism-check-999';
  const format = resolveFormatArg(args.format, players);
  const mode = (args.mode ?? 'hybrid_competitive') as SchedulingMode;

  const r1 = simulateTournament({
    participantCount: players,
    seed,
    config: { format, schedulingMode: mode }
  });
  const r2 = simulateTournament({
    participantCount: players,
    seed,
    config: { format, schedulingMode: mode }
  });

  const normalized1 = JSON.stringify({ ...r1, executionTimeMs: 0 });
  const normalized2 = JSON.stringify({ ...r2, executionTimeMs: 0 });

  if (normalized1 !== normalized2) {
    console.error('FALLO DE DETERMINISMO: Dos ejecuciones con la misma semilla difieren.');
    process.exitCode = 1;
    return;
  }

  console.log(
    `OK — Determinismo verificado byte-a-byte para N=${players}, format=${format}, seed="${seed}" (${r1.plannedRounds} rondas, 0 diferencias).`
  );
}

function runScaleAudit(): void {
  const indRows: Array<{
    players: number;
    format: TournamentFormat;
    rounds: number;
    tables: number;
    partnerRepeats: number;
    violations: number;
    ms: number;
  }> = [];

  let anyFailure = false;

  for (const n of [8, 12, 20, 24, 30, 40, 80, 160, 200]) {
    const format: TournamentFormat = n % 4 === 0 ? 'rounds_all_play' : 'qualifying_elimination';
    const t0 = performance.now();
    const report = simulateTournament({
      participantCount: n,
      seed: `scale-ind-${n}`,
      config: { format, schedulingMode: 'hybrid_competitive' },
      ...(format === 'rounds_all_play' && n >= 40 ? { overrideRounds: 7 } : {})
    });
    const ms = Number((performance.now() - t0).toFixed(1));
    if (report.constraintViolations.length > 0) anyFailure = true;
    indRows.push({
      players: n,
      format,
      rounds: report.plannedRounds,
      tables: report.tablesPerRound,
      partnerRepeats: report.summary.repeatedPartners.totalExcessRepeats,
      violations: report.constraintViolations.length,
      ms
    });
  }

  console.log('=== Auditoría de Escala Individual Clásico (8–200 participantes) ===');
  console.table(indRows);

  const indSwissRows: Array<{
    players: number;
    maxTables: string;
    jornadas: number;
    turns: number;
    repeatPartners: number;
    maxByes: number;
    maxCycleMs: number;
    totalMs: number;
    standingsMs: number;
  }> = [];

  const indSwissMatrix: Array<{ players: number; maxTables: number | null; jornadas: number }> = [
    { players: 8, maxTables: null, jornadas: 3 },
    { players: 12, maxTables: null, jornadas: 4 },
    { players: 20, maxTables: null, jornadas: 5 },
    { players: 24, maxTables: null, jornadas: 5 },
    { players: 30, maxTables: 4, jornadas: 5 },
    { players: 40, maxTables: null, jornadas: 7 },
    { players: 80, maxTables: null, jornadas: 7 },
    { players: 160, maxTables: 20, jornadas: 7 },
    { players: 200, maxTables: 25, jornadas: 6 },
    { players: 200, maxTables: null, jornadas: 7 }
  ];

  for (const sc of indSwissMatrix) {
    const participants: Participant[] = Array.from({ length: sc.players }, (_, i) => ({
      id: `isp-${i + 1}`,
      playerId: `ispl-${i + 1}`,
      number: i + 1,
      displayName: `Jugador ${i + 1}`,
      status: 'active',
      withdrawnAfterRound: null
    }));

    const completedRounds: CompletedRound[] = [];
    const seenPartners = new Set<string>();
    let repeatPartners = 0;
    let maxCycleMs = 0;
    const t0 = performance.now();

    for (let c = 1; c <= sc.jornadas; c += 1) {
      const tc0 = performance.now();
      const generated = generateIndividualSwissCycle({
        participants,
        completedRounds,
        cycleNumber: c,
        totalLogicalRounds: sc.jornadas,
        maxPhysicalTables: sc.maxTables,
        seed: `scale-ind-swiss-${sc.players}-${sc.jornadas}`,
        startingSequentialRoundNumber: completedRounds.length + 1
      });
      maxCycleMs = Math.max(maxCycleMs, performance.now() - tc0);

      for (const r of generated.rounds) {
        completedRounds.push({
          roundNumber: r.roundNumber,
          ...(r.phase ? { phase: r.phase } : {}),
          ...(r.stageName ? { stageName: r.stageName } : {}),
          ...(r.cycleNumber !== undefined ? { cycleNumber: r.cycleNumber } : {}),
          ...(r.turnNumber !== undefined ? { turnNumber: r.turnNumber } : {}),
          byes: r.byes,
          metrics: r.metrics,
          explanations: r.explanations,
          matches: r.matches.map((m, idx) => {
            const ka = makePairKey(m.pairA[0], m.pairA[1]);
            const kb = makePairKey(m.pairB[0], m.pairB[1]);
            if (seenPartners.has(ka)) repeatPartners += 1;
            if (seenPartners.has(kb)) repeatPartners += 1;
            seenPartners.add(ka);
            seenPartners.add(kb);
            const draw = (c + idx) % 9 === 0;
            const aWins = !draw && (c + idx) % 2 === 0;
            return {
              ...m,
              matchId: `m-isw-${r.roundNumber}-${idx}`,
              roundNumber: r.roundNumber,
              status: 'completed' as const,
              pairAScore: draw ? 85 : aWins ? 105 : 70,
              pairBScore: draw ? 85 : aWins ? 70 : 105,
              winnerPair: draw ? null : aWins ? ('A' as const) : ('B' as const),
              outcome: draw ? ('draw' as const) : aWins ? ('pair_a_win' as const) : ('pair_b_win' as const),
              endedBy: draw ? ('time_expired' as const) : ('target_score' as const)
            };
          })
        });
      }
    }

    const totalMs = Number((performance.now() - t0).toFixed(1));
    const st0 = performance.now();
    const standings = calculateIndividualSwissStandings({ participants, completedRounds });
    const standingsMs = Number((performance.now() - st0).toFixed(2));
    const maxByes = Math.max(...standings.map((s) => s.byes));

    if (repeatPartners > 0 || (sc.players % 4 !== 0 && maxByes > 1)) {
      anyFailure = true;
    }

    indSwissRows.push({
      players: sc.players,
      maxTables: sc.maxTables === null ? 'unlimited' : String(sc.maxTables),
      jornadas: sc.jornadas,
      turns: completedRounds.length,
      repeatPartners,
      maxByes,
      maxCycleMs: Number(maxCycleMs.toFixed(1)),
      totalMs,
      standingsMs
    });
  }

  console.log('=== Auditoría de Escala Individual Suizo (8–200 participantes) ===');
  console.table(indSwissRows);

  const swissRows: Array<{
    pairs: number;
    maxTables: string;
    jornadas: number;
    turns: number;
    repeatOpps: number;
    maxByes: number;
    maxCycleMs: number;
    totalMs: number;
    standingsMs: number;
    jsonKb: number;
  }> = [];

  const swissMatrix: Array<{ pairs: number; maxTables: number | null; jornadas: number }> = [
    { pairs: 10, maxTables: null, jornadas: 6 },
    { pairs: 10, maxTables: null, jornadas: 7 },
    { pairs: 20, maxTables: null, jornadas: 6 },
    { pairs: 20, maxTables: null, jornadas: 7 },
    { pairs: 40, maxTables: null, jornadas: 6 },
    { pairs: 40, maxTables: null, jornadas: 7 },
    { pairs: 80, maxTables: null, jornadas: 6 },
    { pairs: 80, maxTables: 20, jornadas: 7 },
    { pairs: 99, maxTables: 20, jornadas: 7 },
    { pairs: 100, maxTables: 20, jornadas: 6 },
    { pairs: 100, maxTables: null, jornadas: 7 }
  ];

  for (const sc of swissMatrix) {
    const participants: Participant[] = Array.from({ length: sc.pairs * 2 }, (_, i) => ({
      id: `p-${i + 1}`,
      playerId: `pl-${i + 1}`,
      number: i + 1,
      displayName: `Jugador ${i + 1}`,
      status: 'active',
      withdrawnAfterRound: null
    }));
    const pairs: FixedPair[] = Array.from({ length: sc.pairs }, (_, i) => ({
      id: `pair-${i + 1}`,
      number: i + 1,
      playerIds: [`p-${i * 2 + 1}`, `p-${i * 2 + 2}`],
      displayName: `Pareja ${i + 1}`,
      status: 'active'
    }));

    const completedRounds: CompletedRound[] = [];
    const seenOpps = new Set<string>();
    let repeatOpps = 0;
    let maxCycleMs = 0;
    const t0 = performance.now();

    for (let c = 1; c <= sc.jornadas; c += 1) {
      const tc0 = performance.now();
      const generated = generateFixedPairsSwissCycle({
        pairs,
        participants,
        completedRounds,
        cycleNumber: c,
        totalLogicalRounds: sc.jornadas,
        maxPhysicalTables: sc.maxTables,
        seed: `scale-swiss-${sc.pairs}-${sc.jornadas}`,
        startingSequentialRoundNumber: completedRounds.length + 1
      });
      maxCycleMs = Math.max(maxCycleMs, performance.now() - tc0);

      for (const r of generated.rounds) {
        completedRounds.push({
          roundNumber: r.roundNumber,
          ...(r.phase ? { phase: r.phase } : {}),
          ...(r.stageName ? { stageName: r.stageName } : {}),
          ...(r.cycleNumber !== undefined ? { cycleNumber: r.cycleNumber } : {}),
          ...(r.turnNumber !== undefined ? { turnNumber: r.turnNumber } : {}),
          byes: r.byes,
          ...(r.byePairIds ? { byePairIds: r.byePairIds } : {}),
          metrics: r.metrics,
          explanations: r.explanations,
          matches: r.matches.map((m, idx) => {
            const key = [m.pairAId ?? '', m.pairBId ?? ''].sort().join('|');
            if (seenOpps.has(key)) repeatOpps += 1;
            seenOpps.add(key);
            const draw = (c + idx) % 7 === 0;
            const aWins = !draw && (c + idx) % 2 === 0;
            return {
              ...m,
              matchId: `m-${r.roundNumber}-${idx}`,
              roundNumber: r.roundNumber,
              status: 'completed' as const,
              pairAScore: draw ? 85 : aWins ? 105 : 70,
              pairBScore: draw ? 85 : aWins ? 70 : 105,
              winnerPair: draw ? null : aWins ? ('A' as const) : ('B' as const),
              outcome: draw ? ('draw' as const) : aWins ? ('pair_a_win' as const) : ('pair_b_win' as const),
              endedBy: draw ? ('time_expired' as const) : ('target_score' as const)
            };
          })
        });
      }
    }

    const totalMs = Number((performance.now() - t0).toFixed(1));
    const st0 = performance.now();
    const standings = calculateFixedPairStandings({
      pairs,
      participants,
      completedRounds,
      scoringMode: 'swiss'
    });
    const standingsMs = Number((performance.now() - st0).toFixed(2));
    const jsonKb = Number((Buffer.byteLength(JSON.stringify(completedRounds), 'utf8') / 1024).toFixed(1));
    const maxByes = Math.max(...standings.map((s) => s.byes));

    if (repeatOpps > 0 || (sc.pairs % 2 === 1 && maxByes > 1)) {
      anyFailure = true;
    }

    swissRows.push({
      pairs: sc.pairs,
      maxTables: sc.maxTables === null ? 'unlimited' : String(sc.maxTables),
      jornadas: sc.jornadas,
      turns: completedRounds.length,
      repeatOpps,
      maxByes,
      maxCycleMs: Number(maxCycleMs.toFixed(1)),
      totalMs,
      standingsMs,
      jsonKb
    });
  }

  console.log('=== Auditoría de Escala Parejas Fijas Suizo (10–100 parejas / hasta 200 jugadores) ===');
  console.table(swissRows);

  const sheetBenchRows: Array<{ players: number; pages: number; pdfKb: number; pdfMs: number }> = [];
  for (const sheetPlayers of [160, 200]) {
    const participants: Participant[] = Array.from({ length: sheetPlayers }, (_, i) => ({
      id: `pdf-p-${i + 1}`,
      playerId: `pdf-pl-${i + 1}`,
      number: i + 1,
      displayName: `Jugador ${i + 1}`,
      status: 'active',
      withdrawnAfterRound: null
    }));
    const cycle1 = generateIndividualSwissCycle({
      participants,
      completedRounds: [],
      cycleNumber: 1,
      totalLogicalRounds: 6,
      maxPhysicalTables: null,
      seed: `scale-pdf-${sheetPlayers}`
    });
    const pt0 = performance.now();
    const pdfRes = generateTableSheetsPdf(
      {
        id: `trn-scale-pdf-${sheetPlayers}`,
        name: `Escala PDF ${sheetPlayers}`,
        modality: 'individual_rotating_pairs',
        status: 'in_progress',
        seed: `scale-pdf-${sheetPlayers}`,
        config: { ...DEFAULT_TOURNAMENT_CONFIG, format: 'individual_swiss' },
        overrideRounds: 6,
        plannedRounds: 6,
        currentRoundNumber: 1,
        participants,
        plannedByesByRound: {},
        eliminationStages: null,
        ruleSnapshot: null,
        scheduledRounds: cycle1.rounds,
        rounds: [
          {
            id: 'scale-r1',
            roundNumber: 1,
            phase: cycle1.rounds[0]!.phase ?? 'regular',
            stageName: cycle1.rounds[0]!.stageName ?? 'Jornada 1',
            cycleNumber: 1,
            turnNumber: 1,
            status: 'in_progress',
            durationSeconds: 1500,
            elapsedBeforeRunMs: 0,
            timerStartedAtUtcMs: null,
            warningFiredAtUtcMs: null,
            expiredFiredAtUtcMs: null,
            matches: cycle1.rounds[0]!.matches.map((m, idx) => ({
              id: `scale-m-${idx + 1}`,
              tableNumber: m.tableNumber,
              pairA: m.pairA,
              pairB: m.pairB,
              status: 'pending',
              pairAScore: null,
              pairBScore: null,
              winnerPair: null,
              outcome: null,
              endedBy: null,
              recordedAt: null
            })),
            byes: cycle1.rounds[0]!.byes,
            eliminatedParticipantIds: [],
            metrics: cycle1.rounds[0]!.metrics,
            explanations: cycle1.rounds[0]!.explanations,
            startedAt: null,
            completedAt: null
          }
        ],
        resultAuditLogs: [],
        finalChampion: null,
        createdAt: '2026-12-14T10:00:00.000Z',
        startedAt: '2026-12-14T10:00:00.000Z',
        completedAt: null,
        updatedAt: '2026-12-14T10:00:00.000Z'
      },
      { locale: 'es', scope: 'jornada' }
    );
    const pdfMs = Number((performance.now() - pt0).toFixed(1));
    const expectedPages = Math.floor(sheetPlayers / 4);
    if (pdfRes.pageCount !== expectedPages) anyFailure = true;
    sheetBenchRows.push({
      players: sheetPlayers,
      pages: pdfRes.pageCount,
      pdfKb: Number((pdfRes.bytes.byteLength / 1024).toFixed(1)),
      pdfMs
    });
  }

  console.log('=== Auditoría PDF Hojas de Mesa (160–200 jugadores) ===');
  console.table(sheetBenchRows);

  if (anyFailure) {
    console.error('FALLO EN AUDITORÍA DE ESCALA');
    process.exitCode = 1;
  }
}

const [, , command = 'single', ...rest] = process.argv;
const parsed = parseArgs(rest);

switch (command) {
  case 'single':
    runSingle(parsed);
    break;
  case 'matrix':
    runMatrix(parsed);
    break;
  case 'verify-determinism':
    runVerifyDeterminism(parsed);
    break;
  case 'scale':
    runScaleAudit();
    break;
  default:
    console.error(`Comando desconocido: ${command}. Usa: single | matrix | verify-determinism | scale`);
    process.exitCode = 1;
}
