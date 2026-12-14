import { describe, expect, it } from 'vitest';
import { SwissPairingError } from '../../src/core/index.js';
import { TournamentService } from '../../src/application/tournament-service.js';
import { BrowserLocalRepository } from '../../src/infrastructure/browser-local-repository.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';

function createService(repo = new InMemoryTournamentRepository()): {
  service: TournamentService;
  repo: InMemoryTournamentRepository;
} {
  let seq = 1;
  let utc = 1_700_500_000_000;
  const service = new TournamentService({
    repository: repo,
    generateId: (prefix) => `${prefix}-indsw-${seq++}`,
    nowIso: () => new Date((utc += 1000)).toISOString(),
    nowUtcMs: () => (utc += 1000)
  });
  return { service, repo };
}

describe('Individual Swiss Application Service (PR-C TDD)', () => {
  it('defaults Individual drafts to individual_swiss, exposes only 2 formats, and runs progressive turns/jornadas with corrections', async () => {
    const { service } = createService();
    const draft = await service.createDraft('Torneo Vecinos 20');
    const names = Array.from({ length: 20 }, (_, i) => `Jugador ${i + 1}`).join('\n');
    await service.addParticipantsBulk(draft.id, names);
    await service.updateConfig(draft.id, { maxPhysicalTables: 3 }, 4); // 5 tables/jornada -> 2 turns (3+2)

    const preview = await service.previewTournament(draft.id);
    expect(preview.format).toBe('individual_swiss');
    expect(preview.availableFormats.map((f) => f.format)).toEqual([
      'individual_swiss',
      'qualifying_elimination'
    ]);
    expect(preview.logicalRoundsCount).toBe(4);
    expect(preview.selectedRounds).toBe(8);
    expect(preview.rulesDocument.summary).toMatch(/adaptación del sistema suizo/i);
    expect(preview.rulesDocument.renderedMarkdown).toMatch(/sin repetir compañeros/i);
    expect(preview.rulesDocument.renderedMarkdown).not.toMatch(/Buchholz/i);

    const started = await service.confirmAndStartTournament(draft.id);
    expect(started.rounds).toHaveLength(1);
    expect(started.rounds[0]!.cycleNumber).toBe(1);
    expect(started.rounds[0]!.turnNumber).toBe(1);
    expect(started.rounds[0]!.stageName).toBe('Jornada 1 · Turno 1');
    expect(started.rounds[0]!.matches).toHaveLength(3);

    // Complete Turn 1 -> opens Turn 2 without generating Jornada 2
    const afterSim1 = await service.simulateCurrentRoundResults(draft.id);
    const turn2 = await service.completeRoundAndAdvance(afterSim1.id);
    expect(turn2.rounds).toHaveLength(2);
    expect(turn2.rounds[1]!.stageName).toBe('Jornada 1 · Turno 2');
    expect(turn2.rounds[1]!.matches).toHaveLength(2);

    // Correcting Turn 1 while still in Jornada 1 Turn 2 succeeds and logs audit
    const t1Match = turn2.rounds[0]!.matches[0]!;
    const afterCorrection = await service.recordMatchResult(turn2.id, {
      matchId: t1Match.id,
      pairAScore: 120,
      pairBScore: 50,
      endedBy: 'target_score',
      reason: 'Ajuste de mesa en Turno 1'
    });
    expect(afterCorrection.resultAuditLogs.some((l) => l.action === 'corrected')).toBe(true);

    // Finish Turn 2 -> generates Jornada 2 progressive pairings
    await service.simulateCurrentRoundResults(draft.id);
    const jornada2 = await service.completeRoundAndAdvance(draft.id);
    expect(jornada2.rounds).toHaveLength(3);
    expect(jornada2.rounds[2]!.cycleNumber).toBe(2);
    expect(jornada2.rounds[2]!.turnNumber).toBe(1);
    expect(jornada2.rounds[2]!.stageName).toBe('Jornada 2 · Turno 1');

    // Once Jornada 2 is generated, correcting Jornada 1 is blocked
    await expect(
      service.recordMatchResult(draft.id, {
        matchId: t1Match.id,
        pairAScore: 100,
        pairBScore: 80,
        endedBy: 'target_score',
        reason: 'Intento tardío'
      })
    ).rejects.toThrow(/no se puede corregir/i);
  });

  it('prevents duplicate next-jornada generation under concurrent cross-tab advances', async () => {
    let clockA = 1_700_600_000_000;
    let clockB = 1_700_600_000_000;
    const sharedStorage = new Map<string, string>();
    const storageStub = {
      get length() {
        return sharedStorage.size;
      },
      clear: () => sharedStorage.clear(),
      getItem: (k: string) => sharedStorage.get(k) ?? null,
      key: (i: number) => Array.from(sharedStorage.keys())[i] ?? null,
      removeItem: (k: string) => sharedStorage.delete(k),
      setItem: (k: string, v: string) => {
        sharedStorage.set(k, v);
      }
    } as unknown as Storage;
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: storageStub },
      configurable: true
    });

    const repoA = new BrowserLocalRepository();
    const repoB = new BrowserLocalRepository();
    let seqA = 1;
    let seqB = 100;
    const svcA = new TournamentService({
      repository: repoA,
      generateId: (p) => `${p}-a-${seqA++}`,
      nowIso: () => new Date((clockA += 1000)).toISOString(),
      nowUtcMs: () => (clockA += 1000)
    });
    const svcB = new TournamentService({
      repository: repoB,
      generateId: (p) => `${p}-b-${seqB++}`,
      nowIso: () => new Date((clockB += 1000)).toISOString(),
      nowUtcMs: () => (clockB += 1000)
    });

    const draft = await svcA.createDraft('Concurrency Ind Swiss');
    await svcA.addParticipantsBulk(draft.id, 'J1\nJ2\nJ3\nJ4\nJ5\nJ6\nJ7\nJ8');
    await svcA.confirmAndStartTournament(draft.id);
    await svcA.simulateCurrentRoundResults(draft.id);

    const [resA, resB] = await Promise.all([
      svcA.completeRoundAndAdvance(draft.id),
      svcB.completeRoundAndAdvance(draft.id)
    ]);

    expect(resA.rounds).toHaveLength(2);
    expect(resB.rounds).toHaveLength(2);
    expect(resA.rounds[1]!.cycleNumber).toBe(2);
    expect(resB.rounds[1]!.cycleNumber).toBe(2);
  });

  it('supports exceptional early termination for Individual Swiss ONLY on proven_impossible while preserving ruleSnapshot', async () => {
    const { service, repo } = createService();
    const draft = await service.createDraft('Early Stop Ind 4P');
    await service.addParticipantsBulk(draft.id, 'P1\nP2\nP3\nP4');
    await service.updateConfig(draft.id, { format: 'individual_swiss' }, 3);
    const started = await service.confirmAndStartTournament(draft.id);
    const originalRules = structuredClone(started.ruleSnapshot);
    const pIds = started.participants.map((p) => p.id);

    const mkRound = (cycle: number, pairA: [string, string], pairB: [string, string], completed: boolean) => ({
      id: `rnd-ind-early-${cycle}`,
      roundNumber: cycle,
      phase: 'regular' as const,
      stageName: `Jornada ${cycle}`,
      cycleNumber: cycle,
      turnNumber: 1,
      status: completed ? ('completed' as const) : ('recording_results' as const),
      durationSeconds: 1500,
      elapsedBeforeRunMs: 0,
      timerStartedAtUtcMs: null,
      warningFiredAtUtcMs: null,
      expiredFiredAtUtcMs: null,
      matches: [
        {
          id: `m-ind-early-${cycle}`,
          tableNumber: 1,
          pairA,
          pairB,
          status: 'completed' as const,
          pairAScore: 100,
          pairBScore: 70,
          winnerPair: 'A' as const,
          outcome: 'pair_a_win' as const,
          endedBy: 'target_score' as const,
          recordedAt: '2026-12-14T10:00:00.000Z'
        }
      ],
      byes: [] as string[],
      eliminatedParticipantIds: [] as string[],
      metrics: started.rounds[0]!.metrics,
      explanations: [`Jornada ${cycle}`],
      startedAt: '2026-12-14T10:00:00.000Z',
      completedAt: completed ? '2026-12-14T10:20:00.000Z' : null
    });

    // Inject exhausted 3 rounds of 4 players with planned logical rounds manually raised to 4
    await repo.save({
      ...started,
      overrideRounds: 4,
      plannedRounds: 4,
      currentRoundNumber: 3,
      ruleSnapshot: {
        ...started.ruleSnapshot!,
        parameters: {
          ...started.ruleSnapshot!.parameters,
          logicalRoundsCount: 4,
          plannedRounds: 4
        }
      },
      rounds: [
        mkRound(1, [pIds[0]!, pIds[1]!], [pIds[2]!, pIds[3]!], true),
        mkRound(2, [pIds[0]!, pIds[2]!], [pIds[1]!, pIds[3]!], true),
        mkRound(3, [pIds[0]!, pIds[3]!], [pIds[1]!, pIds[2]!], false)
      ]
    });

    const refreshed = await repo.getById(draft.id);
    const updatedOriginalRules = structuredClone(refreshed!.ruleSnapshot);

    try {
      await service.completeRoundAndAdvance(draft.id);
      expect.unreachable('Should throw SwissPairingError');
    } catch (err) {
      expect(err).toBeInstanceOf(SwissPairingError);
      expect((err as SwissPairingError).reason).toBe('proven_impossible');
    }

    const finishedEarly = await service.finalizeSwissTournamentEarly(draft.id);
    expect(finishedEarly.status).toBe('completed');
    expect(finishedEarly.earlyTermination?.reason).toBe('swiss_pairing_proven_impossible');
    expect(finishedEarly.earlyTermination?.completedLogicalRounds).toBe(3);
    expect(finishedEarly.earlyTermination?.plannedLogicalRounds).toBe(4);
    expect(finishedEarly.ruleSnapshot).toEqual(updatedOriginalRules);
    expect(originalRules?.parameters.participantCount).toBe(4);
  });

  it('preserves full backward compatibility with saved legacy rounds_all_play tournaments', async () => {
    const { service } = createService();
    const draft = await service.createDraft('Legacy Rounds All Play');
    await service.addParticipantsBulk(draft.id, 'L1\nL2\nL3\nL4\nL5\nL6\nL7\nL8');
    await service.updateConfig(draft.id, { format: 'rounds_all_play' }, 2);

    const preview = await service.previewTournament(draft.id, { strictRequestedFormat: true });
    expect(preview.format).toBe('rounds_all_play');
    expect(preview.selectedRounds).toBe(2);

    const started = await service.confirmAndStartTournament(draft.id);
    expect(started.config.format).toBe('rounds_all_play');
    await service.simulateCurrentRoundResults(draft.id);
    await service.completeRoundAndAdvance(draft.id);
    await service.simulateCurrentRoundResults(draft.id);
    const done = await service.completeRoundAndAdvance(draft.id);
    expect(done.status).toBe('completed');
  });
});
