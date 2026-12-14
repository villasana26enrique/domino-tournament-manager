import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TOURNAMENT_CONFIG,
  calculateFixedPairStandings,
  computeTournamentStats,
  generateFixedPairsSwissCycle,
  simulateTournament,
  validateTournamentConfig,
  type CompletedRound,
  type FixedPair,
  type Participant,
  type RecordedMatch
} from '../../src/core/index.js';
import { TournamentService } from '../../src/application/tournament-service.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';

function makePairsAndPlayers(pairCount: number): {
  participants: Participant[];
  pairs: FixedPair[];
} {
  const participants: Participant[] = Array.from({ length: pairCount * 2 }, (_, idx) => ({
    id: `par-${idx + 1}`,
    playerId: `ply-${idx + 1}`,
    number: idx + 1,
    displayName: `Jugador ${idx + 1}`,
    status: 'active',
    withdrawnAfterRound: null
  }));

  const pairs: FixedPair[] = Array.from({ length: pairCount }, (_, idx) => {
    const p1 = participants[idx * 2]!;
    const p2 = participants[idx * 2 + 1]!;
    return {
      id: `pair-${idx + 1}`,
      number: idx + 1,
      playerIds: [p1.id, p2.id],
      displayName: `${p1.displayName} / ${p2.displayName}`,
      status: 'active'
    };
  });

  return { participants, pairs };
}

function createTestService(): TournamentService {
  let seq = 1;
  let utc = 1_700_300_000_000;
  return new TournamentService({
    repository: new InMemoryTournamentRepository(),
    generateId: (prefix) => `${prefix}-scale-${seq++}`,
    nowIso: () => new Date((utc += 1000)).toISOString(),
    nowUtcMs: () => (utc += 1000)
  });
}

describe('Phase 1 — Capacity Audit (8–200 participants / 10–100 pairs) & Flexible Tables', () => {
  it('accepts arbitrary valid maxPhysicalTables integers up to 500 and rejects invalid values', () => {
    for (const maxPhysicalTables of [null, 1, 3, 7, 15, 25, 40, 50, 150, 500]) {
      const validated = validateTournamentConfig({
        ...DEFAULT_TOURNAMENT_CONFIG,
        maxPhysicalTables
      });
      expect(validated.maxPhysicalTables).toBe(maxPhysicalTables);
    }

    for (const bad of [0, -1, 1.5, 501]) {
      expect(() =>
        validateTournamentConfig({
          ...DEFAULT_TOURNAMENT_CONFIG,
          maxPhysicalTables: bad
        })
      ).toThrow();
    }
  });

  it('simulates Individual tournaments cleanly from 8 up to 200 participants with 0 violations', () => {
    const sizes = [8, 12, 20, 24, 30, 40, 80, 160, 200];

    for (const n of sizes) {
      const format = n % 4 === 0 ? 'rounds_all_play' : 'qualifying_elimination';
      const t0 = performance.now();
      const report = simulateTournament({
        participantCount: n,
        seed: `scale-ind-${n}`,
        config: { format, schedulingMode: 'hybrid_competitive' },
        ...(format === 'rounds_all_play' && n >= 40 ? { overrideRounds: 7 } : {})
      });
      const elapsedMs = performance.now() - t0;

      expect(report.participantCount).toBe(n);
      expect(report.constraintViolations).toEqual([]);
      expect(elapsedMs).toBeLessThan(3000);
    }
  });

  it('runs Fixed Pairs Swiss for 10 to 100 pairs (up to 200 players) across 6 & 7 jornadas with 0 repeats and fast budget', () => {
    const scenarios: Array<{ pairCount: number; maxPhysicalTables: number | null; jornadas: number }> = [
      { pairCount: 10, maxPhysicalTables: 3, jornadas: 6 },
      { pairCount: 20, maxPhysicalTables: 7, jornadas: 7 },
      { pairCount: 40, maxPhysicalTables: 15, jornadas: 6 },
      { pairCount: 80, maxPhysicalTables: 40, jornadas: 7 },
      { pairCount: 99, maxPhysicalTables: 25, jornadas: 7 },
      { pairCount: 100, maxPhysicalTables: 50, jornadas: 6 },
      { pairCount: 100, maxPhysicalTables: null, jornadas: 7 }
    ];

    for (const sc of scenarios) {
      const { participants, pairs } = makePairsAndPlayers(sc.pairCount);
      const completedRounds: CompletedRound[] = [];
      const seenOpponents = new Set<string>();
      const matchesPerCycle = Math.floor(sc.pairCount / 2);
      const effectiveTables =
        sc.maxPhysicalTables === null
          ? matchesPerCycle
          : Math.min(sc.maxPhysicalTables, matchesPerCycle);
      const expectedTurnsPerCycle = Math.ceil(matchesPerCycle / effectiveTables);

      for (let cycle = 1; cycle <= sc.jornadas; cycle += 1) {
        const tc0 = performance.now();
        const generated = generateFixedPairsSwissCycle({
          pairs,
          participants,
          completedRounds,
          cycleNumber: cycle,
          totalLogicalRounds: sc.jornadas,
          maxPhysicalTables: sc.maxPhysicalTables,
          seed: `swiss-scale-${sc.pairCount}-${sc.jornadas}`,
          startingSequentialRoundNumber: completedRounds.length + 1
        });
        const cycleMs = performance.now() - tc0;

        expect(cycleMs).toBeLessThan(1500);
        expect(generated.rounds).toHaveLength(expectedTurnsPerCycle);

        const seenPairsInCycle = new Set<string>();
        const seenPlayersInCycle = new Set<string>();

        for (const r of generated.rounds) {
          if (sc.maxPhysicalTables !== null) {
            expect(r.matches.length).toBeLessThanOrEqual(sc.maxPhysicalTables);
          }

          const recordedMatches: RecordedMatch[] = r.matches.map((m, idx) => {
            const pA = m.pairAId!;
            const pB = m.pairBId!;
            expect(pA).not.toBe(pB);
            expect(seenPairsInCycle.has(pA)).toBe(false);
            expect(seenPairsInCycle.has(pB)).toBe(false);
            seenPairsInCycle.add(pA);
            seenPairsInCycle.add(pB);

            for (const pid of [...m.pairA, ...m.pairB]) {
              expect(seenPlayersInCycle.has(pid)).toBe(false);
              seenPlayersInCycle.add(pid);
            }

            const oppKey = [pA, pB].sort().join('|');
            expect(seenOpponents.has(oppKey)).toBe(false);
            seenOpponents.add(oppKey);

            const draw = (cycle + idx) % 7 === 0;
            const aWins = !draw && (cycle + idx) % 2 === 0;
            return {
              ...m,
              matchId: `m-${r.roundNumber}-${idx}`,
              roundNumber: r.roundNumber,
              status: 'completed',
              pairAScore: draw ? 85 : aWins ? 105 : 70,
              pairBScore: draw ? 85 : aWins ? 70 : 105,
              winnerPair: draw ? null : aWins ? 'A' : 'B',
              outcome: draw ? 'draw' : aWins ? 'pair_a_win' : 'pair_b_win',
              endedBy: draw ? 'time_expired' : 'target_score'
            };
          });

          completedRounds.push({
            roundNumber: r.roundNumber,
            ...(r.phase ? { phase: r.phase } : {}),
            ...(r.stageName ? { stageName: r.stageName } : {}),
            ...(r.cycleNumber !== undefined ? { cycleNumber: r.cycleNumber } : {}),
            ...(r.turnNumber !== undefined ? { turnNumber: r.turnNumber } : {}),
            matches: recordedMatches,
            byes: r.byes,
            ...(r.byePairIds ? { byePairIds: r.byePairIds } : {}),
            metrics: r.metrics,
            explanations: r.explanations
          });
        }
      }

      const st0 = performance.now();
      const standings = calculateFixedPairStandings({
        pairs,
        participants,
        completedRounds,
        scoringMode: 'swiss'
      });
      const standingsMs = performance.now() - st0;

      expect(standingsMs).toBeLessThan(200);
      expect(standings).toHaveLength(sc.pairCount);

      if (sc.pairCount === 99) {
        const byes = standings.map((s) => s.byes);
        expect(byes.reduce((a, b) => a + b, 0)).toBe(7);
        expect(Math.max(...byes)).toBeLessThanOrEqual(1);
      }

      if (sc.pairCount === 100 && sc.jornadas === 7) {
        const serializedBytes = Buffer.byteLength(JSON.stringify(completedRounds), 'utf8');
        expect(serializedBytes).toBeLessThan(512 * 1024);
      }
    }
  });

  it('handles bulk registration for 200 individual players and 100 fixed pairs cleanly', async () => {
    const svc = createTestService();

    const indDraft = await svc.createDraft('Bulk 200 Ind', {
      modality: 'individual_rotating_pairs'
    });
    const raw200 = Array.from({ length: 200 }, (_, i) => `Jugador Ind ${i + 1}`).join('\n');
    const updatedInd = await svc.addParticipantsBulk(indDraft.id, `${raw200}\nJugador Ind 1`);
    expect(updatedInd.participants).toHaveLength(200);
    expect(updatedInd.participants[0]!.number).toBe(1);
    expect(updatedInd.participants[199]!.number).toBe(200);
    expect(new Set(updatedInd.participants.map((p) => p.id)).size).toBe(200);

    const pairsDraft = await svc.createDraft('Bulk 100 Pairs', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    const raw100Pairs = Array.from(
      { length: 100 },
      (_, i) => `CompA ${i + 1} / CompB ${i + 1}`
    ).join('\n');
    const updatedPairs = await svc.addFixedPairsBulk(pairsDraft.id, raw100Pairs);
    expect(updatedPairs.participants).toHaveLength(200);
    expect(updatedPairs.fixedPairs).toHaveLength(100);
    expect(updatedPairs.fixedPairs![0]!.number).toBe(1);
    expect(updatedPairs.fixedPairs![99]!.number).toBe(100);
    expect(new Set(updatedPairs.fixedPairs!.map((p) => p.id)).size).toBe(100);

    await expect(svc.addFixedPair(pairsDraft.id, 'CompA 1', 'Otro Jugador')).rejects.toThrow();
  });

  it('preserves stageName on highestMatchScore and largestVictoryMargin only when round.stageName is provided', () => {
    const { participants } = makePairsAndPlayers(2);
    const completedWithStage: CompletedRound[] = [
      {
        roundNumber: 7,
        stageName: 'Jornada 4 · Turno 1',
        cycleNumber: 4,
        turnNumber: 1,
        byes: [],
        explanations: [],
        metrics: {
          repeatedPartnersInRound: 0,
          repeatedOpponentsInRound: 0,
          cumulativeMaxPartnerRepeats: 0,
          cumulativeMaxOpponentRepeats: 0,
          cumulativeByeSpread: 0,
          consecutiveByesCount: 0,
          competitiveSpreadAvg: 0,
          allHardConstraintsSatisfied: true
        },
        matches: [
          {
            matchId: 'm-1',
            roundNumber: 7,
            tableNumber: 1,
            pairA: [participants[0]!.id, participants[1]!.id],
            pairB: [participants[2]!.id, participants[3]!.id],
            status: 'completed',
            pairAScore: 120,
            pairBScore: 40,
            winnerPair: 'A',
            outcome: 'pair_a_win',
            endedBy: 'target_score'
          }
        ]
      }
    ];

    const statsWithStage = computeTournamentStats(participants, completedWithStage, []);
    expect(statsWithStage.highestMatchScore).toEqual({
      roundNumber: 7,
      tableNumber: 1,
      score: 120,
      loserScore: 40,
      stageName: 'Jornada 4 · Turno 1'
    });
    expect(statsWithStage.largestVictoryMargin).toEqual({
      roundNumber: 7,
      tableNumber: 1,
      margin: 80,
      winnerScore: 120,
      loserScore: 40,
      stageName: 'Jornada 4 · Turno 1'
    });
  });
});
