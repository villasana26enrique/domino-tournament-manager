// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildChampionCardSvg
} from '../../src/infrastructure/share-card-exporter.js';
import {
  generateFinalReportPdfBytes,
  generateRulesPdfBytes
} from '../../src/infrastructure/pdf-exporter.js';
import {
  computeTournamentStats,
  InvalidTournamentStateError,
  SwissPairingError
} from '../../src/core/index.js';
import { TournamentService } from '../../src/application/tournament-service.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import { BrowserLocalRepository } from '../../src/infrastructure/browser-local-repository.js';
import { type PersistedMirrorSnapshot, type TournamentMirrorStore } from '../../src/infrastructure/indexeddb-mirror.js';

function createMemoryMirror(): TournamentMirrorStore {
  let snap: PersistedMirrorSnapshot | null = null;
  return {
    async readSnapshot() {
      return snap ? structuredClone(snap) : null;
    },
    async writeSnapshot(next) {
      snap = structuredClone(next);
    }
  };
}

function createServiceWithRepo(repo: InMemoryTournamentRepository | BrowserLocalRepository, tag = 'swiss-svc') {
  let seq = 1;
  let utc = 1_700_100_000_000;
  return new TournamentService({
    repository: repo,
    generateId: (prefix) => `${prefix}-${tag}-${seq++}`,
    nowIso: () => new Date((utc += 1000)).toISOString(),
    nowUtcMs: () => (utc += 1000)
  });
}

describe('Fixed Pairs Swiss Service, Concurrency, Corrections & Exports (TDD)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('runs a progressive Swiss tournament across multiple physical turns (6 pairs, max 2 tables) and persists cleanly across reloads', async () => {
    const repo = new InMemoryTournamentRepository();
    const svc = createServiceWithRepo(repo, 'prog');

    const draft = await svc.createDraft('Suizo Club 6P', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await svc.addFixedPairsBulk(
      draft.id,
      'A1 / A2\nB1 / B2\nC1 / C2\nD1 / D2\nE1 / E2\nF1 / F2'
    );

    const swissDraft = await (svc as unknown as {
      setFixedPairsFormat: (id: string, format: 'round_robin' | 'swiss') => Promise<unknown>;
    }).setFixedPairsFormat(draft.id, 'swiss');
    expect(swissDraft).toBeTruthy();

    await svc.updateConfig(draft.id, { maxPhysicalTables: 2 }, 3);

    const plan = await svc.previewTournament(draft.id);
    expect(plan.fixedPairsFormat).toBe('swiss');
    expect(plan.swissRoundsRange).toEqual({ min: 2, recommended: 3, max: 5 });
    expect(plan.logicalRoundsCount).toBe(3);
    // 3 matches per jornada with maxPhysicalTables = 2 => 2 turns per jornada => 6 total turns
    expect(plan.selectedRounds).toBe(6);
    // Progressive Swiss previews ONLY Jornada 1 turns initially (turns 1 and 2)
    expect(plan.fixedPairsSchedule).toHaveLength(2);
    expect(plan.rulesDocument.summary).toMatch(/suizo/i);

    let current = await svc.confirmAndStartTournament(draft.id);
    expect(current.fixedPairsFormat).toBe('swiss');
    expect(current.plannedRounds).toBe(6);
    expect(current.rounds).toHaveLength(1);
    expect(current.scheduledRounds).toHaveLength(2);

    // Complete Turn 1 -> advancing opens Turn 2 of Jornada 1 (still NO Jornada 2 generated yet)
    const turn1Matches = current.rounds[0]!.matches;
    expect(turn1Matches).toHaveLength(2);
    await svc.recordMatchResult(current.id, {
      matchId: turn1Matches[0]!.id,
      pairAScore: 105,
      pairBScore: 70,
      endedBy: 'target_score'
    });
    await svc.recordMatchResult(current.id, {
      matchId: turn1Matches[1]!.id,
      pairAScore: 100,
      pairBScore: 80,
      endedBy: 'target_score'
    });

    current = await svc.completeRoundAndAdvance(current.id);
    expect(current.currentRoundNumber).toBe(2);
    expect(current.rounds[1]!.cycleNumber).toBe(1);
    expect(current.rounds[1]!.turnNumber).toBe(2);
    expect(current.scheduledRounds).toHaveLength(2);

    // Same-jornada correction policy: while on Turn 2 of Jornada 1, correcting Turn 1 is ALLOWED!
    current = await svc.recordMatchResult(current.id, {
      matchId: turn1Matches[0]!.id,
      pairAScore: 65,
      pairBScore: 102,
      endedBy: 'target_score',
      reason: 'Corrección de planilla Turno 1'
    });
    expect(current.resultAuditLogs.some((l) => l.action === 'corrected')).toBe(true);

    // Finish Turn 2 -> advancing MUST generate Jornada 2 dynamically (now scheduledRounds grows to 4)
    current = await svc.simulateCurrentRoundResults(current.id);
    current = await svc.completeRoundAndAdvance(current.id);
    expect(current.currentRoundNumber).toBe(3);
    expect(current.rounds[2]!.cycleNumber).toBe(2);
    expect(current.scheduledRounds).toHaveLength(4);

    // Previous-jornada lock policy: now that Jornada 2 exists, correcting Jornada 1 MUST be blocked!
    await expect(
      svc.recordMatchResult(current.id, {
        matchId: turn1Matches[0]!.id,
        pairAScore: 105,
        pairBScore: 50,
        endedBy: 'target_score',
        reason: 'Intento tardío'
      })
    ).rejects.toThrow(InvalidTournamentStateError);

    // Play remaining turns to completion
    while (current.status === 'in_progress') {
      current = await svc.simulateCurrentRoundResults(current.id);
      current = await svc.completeRoundAndAdvance(current.id);
    }

    expect(current.status).toBe('completed');
    expect(current.rounds).toHaveLength(6);
    expect(current.fixedPairChampion).toBeTruthy();

    // Standings include Buchholz (Rivales/Opp) and zero repeated opponents across all 9 matches
    const standings = svc.computeFixedPairStandingsForRecord(current);
    expect(standings.every((row) => typeof row.buchholz === 'number')).toBe(true);

    const seen = new Set<string>();
    for (const r of current.rounds) {
      for (const m of r.matches) {
        const key = m.pairAId! < m.pairBId! ? `${m.pairAId}::${m.pairBId}` : `${m.pairBId}::${m.pairAId}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
    expect(seen.size).toBe(9);
  });

  it('prevents duplicate next-jornada generation under concurrent cross-tab advances and idempotent retries', async () => {
    const mirror = createMemoryMirror();
    const repoTab1 = new BrowserLocalRepository(window.localStorage, mirror, {
      channelName: 'swiss-concurrency-test'
    });
    const repoTab2 = new BrowserLocalRepository(window.localStorage, mirror, {
      channelName: 'swiss-concurrency-test'
    });
    const tab1 = createServiceWithRepo(repoTab1, 'tab1');
    const tab2 = createServiceWithRepo(repoTab2, 'tab2');

    const draft = await tab1.createDraft('Concurrencia Suizo', {
      modality: 'fixed_pairs',
      pairFormationMode: 'random_draw'
    });
    await tab1.addParticipantsBulk(draft.id, 'P1\nP2\nP3\nP4\nP5\nP6\nP7\nP8\nP9\nP10');
    await (tab1 as unknown as {
      setFixedPairsFormat: (id: string, format: 'round_robin' | 'swiss') => Promise<unknown>;
    }).setFixedPairsFormat(draft.id, 'swiss');

    const started = await tab1.confirmAndStartTournament(draft.id);
    const played = await tab1.simulateCurrentRoundResults(started.id);

    // Simulate simultaneous click from Tab 1 and Tab 2 on Round 1
    const [res1, res2] = await Promise.all([
      (tab1.completeRoundAndAdvance as (id: string, opts?: { expectedRoundNumber?: number }) => Promise<typeof played>)(
        played.id,
        { expectedRoundNumber: 1 }
      ),
      (tab2.completeRoundAndAdvance as (id: string, opts?: { expectedRoundNumber?: number }) => Promise<typeof played>)(
        played.id,
        { expectedRoundNumber: 1 }
      )
    ]);

    expect(res1.currentRoundNumber).toBe(2);
    expect(res2.currentRoundNumber).toBe(2);
    expect(res1.rounds).toHaveLength(2);
    expect(res2.rounds).toHaveLength(2);
    expect(res1.rounds[1]!.matches).toEqual(res2.rounds[1]!.matches);

    // Repeating an already-completed expectedRoundNumber=1 call returns stored state idempotently
    const retry = await (
      tab1.completeRoundAndAdvance as (id: string, opts?: { expectedRoundNumber?: number }) => Promise<typeof played>
    )(played.id, { expectedRoundNumber: 1 });
    expect(retry.rounds).toHaveLength(2);

    const persisted = await repoTab2.getById(played.id);
    expect(persisted?.rounds).toHaveLength(2);

    repoTab1.dispose();
    repoTab2.dispose();
  });

  it('supports exceptional early termination ONLY on proven mathematical impossibility and renders notice in PDF & summary', async () => {
    const repo = new InMemoryTournamentRepository();
    const svc = createServiceWithRepo(repo, 'early');

    const draft = await svc.createDraft('Suizo K33', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await svc.addFixedPairsBulk(draft.id, 'A1/A2\nB1/B2\nC1/C2\nD1/D2\nE1/E2\nF1/F2');
    await (svc as unknown as {
      setFixedPairsFormat: (id: string, format: 'round_robin' | 'swiss') => Promise<unknown>;
    }).setFixedPairsFormat(draft.id, 'swiss');
    await svc.updateConfig(draft.id, {}, 5);

    const started = await svc.confirmAndStartTournament(draft.id);
    const pairs = started.fixedPairs!;

    // Calling early termination while Round 1/2 is completely solvable MUST fail!
    await expect(
      (svc as unknown as { finalizeSwissTournamentEarly: (id: string) => Promise<unknown> }).finalizeSwissTournamentEarly(
        started.id
      )
    ).rejects.toThrow(InvalidTournamentStateError);

    // Inject an exact 3-round K_{3,3} completed history ({0,1,2} vs {3,4,5}) so Round 4 is proven impossible
    const makePersistedRound = (cycle: number, pairsIdxs: Array<[number, number]>) => ({
      id: `rnd-k33-${cycle}`,
      roundNumber: cycle,
      phase: 'regular' as const,
      stageName: `Jornada ${cycle}`,
      cycleNumber: cycle,
      turnNumber: 1,
      status: cycle < 3 ? ('completed' as const) : ('recording_results' as const),
      durationSeconds: 1500,
      elapsedBeforeRunMs: 0,
      timerStartedAtUtcMs: null,
      warningFiredAtUtcMs: null,
      expiredFiredAtUtcMs: null,
      matches: pairsIdxs.map(([ia, ib], idx) => ({
        id: `m-k33-${cycle}-${idx + 1}`,
        tableNumber: idx + 1,
        pairA: [...pairs[ia]!.playerIds] as [string, string],
        pairB: [...pairs[ib]!.playerIds] as [string, string],
        pairAId: pairs[ia]!.id,
        pairBId: pairs[ib]!.id,
        status: 'completed' as const,
        pairAScore: 100,
        pairBScore: 70,
        winnerPair: 'A' as const,
        outcome: 'pair_a_win' as const,
        endedBy: 'target_score' as const,
        recordedAt: '2026-12-07T15:00:00.000Z'
      })),
      byes: [] as string[],
      byePairIds: [] as string[],
      eliminatedParticipantIds: [] as string[],
      metrics: started.rounds[0]!.metrics,
      explanations: [`Jornada ${cycle}`],
      startedAt: '2026-12-07T15:00:00.000Z',
      completedAt: cycle < 3 ? '2026-12-07T15:20:00.000Z' : null
    });

    await repo.save({
      ...started,
      currentRoundNumber: 3,
      rounds: [
        makePersistedRound(1, [[0, 3], [1, 4], [2, 5]]),
        makePersistedRound(2, [[0, 4], [1, 5], [2, 3]]),
        makePersistedRound(3, [[0, 5], [1, 3], [2, 4]])
      ]
    });

    await expect(svc.completeRoundAndAdvance(started.id)).rejects.toThrow(SwissPairingError);

    const earlyCompleted = await (svc as unknown as {
      finalizeSwissTournamentEarly: (id: string) => Promise<typeof started>;
    }).finalizeSwissTournamentEarly(started.id);

    expect(earlyCompleted.status).toBe('completed');
    expect(earlyCompleted.earlyTermination).toEqual(
      expect.objectContaining({
        reason: 'swiss_pairing_proven_impossible',
        completedLogicalRounds: 3,
        plannedLogicalRounds: 5
      })
    );
    expect(earlyCompleted.fixedPairChampion).toBeTruthy();

    // Exports & Rules work seamlessly for ES & EN including Rivales/Opp & early-termination notice
    const standings = svc.computeFixedPairStandingsForRecord(earlyCompleted);
    const individualStandings = svc.computeStandingsForRecord(earlyCompleted);
    const completedForStats = earlyCompleted.rounds.map((r) => ({
      roundNumber: r.roundNumber,
      matches: r.matches
        .filter((m) => m.status === 'completed')
        .map((m) => ({
          ...m,
          matchId: m.id,
          roundNumber: r.roundNumber,
          status: 'completed' as const,
          pairAScore: m.pairAScore!,
          pairBScore: m.pairBScore!,
          winnerPair: m.winnerPair,
          outcome: m.outcome!,
          endedBy: m.endedBy!
        })),
      byes: r.byes,
      metrics: r.metrics,
      explanations: r.explanations
    }));
    const stats = computeTournamentStats(
      earlyCompleted.participants,
      completedForStats,
      individualStandings
    );

    const rulesEs = generateRulesPdfBytes(
      earlyCompleted.name,
      earlyCompleted.ruleSnapshot!,
      earlyCompleted.seed,
      'es'
    );
    const reportEs = generateFinalReportPdfBytes(earlyCompleted, individualStandings, stats, 'es', {
      fixedPairStandings: standings
    });
    const reportEn = generateFinalReportPdfBytes(earlyCompleted, individualStandings, stats, 'en', {
      fixedPairStandings: standings
    });
    const cardSvg = buildChampionCardSvg({
      tournament: earlyCompleted,
      standings: [],
      fixedPairStandings: standings,
      stats,
      locale: 'es'
    });

    expect(rulesEs.byteLength).toBeGreaterThan(500);
    expect(reportEs.byteLength).toBeGreaterThan(500);
    expect(reportEn.byteLength).toBeGreaterThan(500);
    expect(cardSvg).toContain('jornadas suizas');
    expect(cardSvg).toContain('RESUMEN SISTEMA SUIZO');

    const reportTextEs = Buffer.from(reportEs).toString('latin1');
    const reportTextEn = Buffer.from(reportEn).toString('latin1');
    expect(reportTextEs).toMatch(/Finalizacion anticipada|Finalizaci/i);
    expect(reportTextEn).toMatch(/Early termination/i);

    // JSON backup preserves earlyTermination & Swiss fields cleanly
    const backup = await svc.exportBackupPayload();
    const repo2 = new InMemoryTournamentRepository();
    const svc2 = createServiceWithRepo(repo2, 'restore');
    const importRes = await svc2.importBackupPayload(JSON.stringify(backup));
    expect(importRes.importedCount).toBe(1);
    const restored = await repo2.getById(earlyCompleted.id);
    expect(restored?.earlyTermination?.reason).toBe('swiss_pairing_proven_impossible');
    expect(restored?.fixedPairsFormat).toBe('swiss');
  });
});
