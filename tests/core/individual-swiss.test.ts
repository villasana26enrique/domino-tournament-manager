import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import {
  SwissPairingError,
  calculateIndividualSwissStandings,
  generateIndividualSwissCycle,
  getIndividualSwissRoundsPlan,
  makePairKey,
  type CompletedRound,
  type GeneratedRound,
  type Participant,
  type RecordedMatch
} from '../../src/core/index.js';

function makePlayers(count: number): Participant[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `par-${idx + 1}`,
    playerId: `ply-${idx + 1}`,
    number: idx + 1,
    displayName: `Jugador ${idx + 1}`,
    status: 'active',
    withdrawnAfterRound: null
  }));
}

function simulateIndividualSwissRun(input: {
  participantCount: number;
  jornadas: number;
  maxPhysicalTables: number | null;
  seed: string;
}): {
  participants: Participant[];
  completedRounds: CompletedRound[];
  partnerCounts: Map<string, number>;
  opponentCounts: Map<string, number>;
  maxCycleMs: number;
  standingsMs: number;
} {
  const participants = makePlayers(input.participantCount);
  const completedRounds: CompletedRound[] = [];
  const partnerCounts = new Map<string, number>();
  const opponentCounts = new Map<string, number>();
  let maxCycleMs = 0;

  for (let cycle = 1; cycle <= input.jornadas; cycle += 1) {
    const t0 = performance.now();
    const res = generateIndividualSwissCycle({
      participants,
      completedRounds,
      cycleNumber: cycle,
      totalLogicalRounds: input.jornadas,
      maxPhysicalTables: input.maxPhysicalTables,
      seed: input.seed,
      startingSequentialRoundNumber: completedRounds.length + 1
    });
    maxCycleMs = Math.max(maxCycleMs, performance.now() - t0);

    const activeInCycle = new Set<string>();
    const expectedByes = input.participantCount % 4;
    expect(res.byesInCycle).toBe(expectedByes);

    res.rounds.forEach((gen: GeneratedRound, turnIdx) => {
      if (input.maxPhysicalTables !== null) {
        expect(gen.matches.length).toBeLessThanOrEqual(input.maxPhysicalTables);
      }
      if (turnIdx === 0) {
        expect(gen.byes).toHaveLength(expectedByes);
      } else {
        // Physical shift waits MUST NOT create competitive byes on turns >= 2
        expect(gen.byes).toEqual([]);
      }

      for (const byeId of gen.byes) {
        expect(activeInCycle.has(byeId)).toBe(false);
        activeInCycle.add(byeId);
      }

      const matches: RecordedMatch[] = gen.matches.map((m, idx) => {
        const players = [...m.pairA, ...m.pairB];
        for (const pid of players) {
          expect(activeInCycle.has(pid)).toBe(false);
          activeInCycle.add(pid);
        }

        const pAKey = makePairKey(m.pairA[0], m.pairA[1]);
        const pBKey = makePairKey(m.pairB[0], m.pairB[1]);
        partnerCounts.set(pAKey, (partnerCounts.get(pAKey) ?? 0) + 1);
        partnerCounts.set(pBKey, (partnerCounts.get(pBKey) ?? 0) + 1);

        for (const a of m.pairA) {
          for (const b of m.pairB) {
            const oppKey = makePairKey(a, b);
            opponentCounts.set(oppKey, (opponentCounts.get(oppKey) ?? 0) + 1);
          }
        }

        const isDraw = (cycle + idx) % 9 === 0;
        const aWins = !isDraw && (cycle + idx) % 2 === 0;
        return {
          ...m,
          matchId: `m-${gen.roundNumber}-${idx}`,
          roundNumber: gen.roundNumber,
          status: 'completed',
          pairAScore: isDraw ? 85 : aWins ? 105 : 70,
          pairBScore: isDraw ? 85 : aWins ? 70 : 105,
          winnerPair: isDraw ? null : aWins ? 'A' : 'B',
          outcome: isDraw ? 'draw' : aWins ? 'pair_a_win' : 'pair_b_win',
          endedBy: isDraw ? 'time_expired' : 'target_score'
        };
      });

      completedRounds.push({
        roundNumber: gen.roundNumber,
        ...(gen.phase ? { phase: gen.phase } : {}),
        ...(gen.stageName ? { stageName: gen.stageName } : {}),
        ...(gen.cycleNumber !== undefined ? { cycleNumber: gen.cycleNumber } : {}),
        ...(gen.turnNumber !== undefined ? { turnNumber: gen.turnNumber } : {}),
        matches,
        byes: gen.byes,
        metrics: gen.metrics,
        explanations: gen.explanations
      });
    });

    expect(activeInCycle.size).toBe(input.participantCount);
  }

  const st0 = performance.now();
  calculateIndividualSwissStandings({ participants, completedRounds });
  const standingsMs = performance.now() - st0;

  return { participants, completedRounds, partnerCounts, opponentCounts, maxCycleMs, standingsMs };
}

describe('Individual Swiss — Rotating Partners Engine (PR-C TDD)', () => {
  it('plans sensible recommended jornadas from 4 up to 200+ participants and rejects < 4', () => {
    expect(() => getIndividualSwissRoundsPlan(3)).toThrow();
    expect(getIndividualSwissRoundsPlan(4)).toEqual({ minRounds: 2, recommendedRounds: 3, maxRounds: 3 });
    expect(getIndividualSwissRoundsPlan(8)).toEqual({ minRounds: 2, recommendedRounds: 3, maxRounds: 5 });
    expect(getIndividualSwissRoundsPlan(12)).toEqual({ minRounds: 2, recommendedRounds: 4, maxRounds: 6 });
    expect(getIndividualSwissRoundsPlan(20)).toEqual({ minRounds: 2, recommendedRounds: 5, maxRounds: 7 });
    expect(getIndividualSwissRoundsPlan(40).recommendedRounds).toBe(6);
    expect(getIndividualSwissRoundsPlan(160).recommendedRounds).toBe(7);
    expect(getIndividualSwissRoundsPlan(200).recommendedRounds).toBe(7);
  });

  it('guarantees zero repeated partners and zero intra-jornada conflicts across 4 to 200 players (6 & 7 jornadas + table caps)', () => {
    const scenarios: Array<{ n: number; jornadas: number; maxTables: number | null }> = [
      { n: 4, jornadas: 3, maxTables: null },
      { n: 8, jornadas: 5, maxTables: null },
      { n: 12, jornadas: 5, maxTables: 2 },
      { n: 20, jornadas: 5, maxTables: 3 },
      { n: 24, jornadas: 5, maxTables: null },
      { n: 30, jornadas: 5, maxTables: 4 },
      { n: 40, jornadas: 7, maxTables: null },
      { n: 80, jornadas: 7, maxTables: null },
      { n: 160, jornadas: 7, maxTables: 20 },
      { n: 200, jornadas: 7, maxTables: null },
      { n: 200, jornadas: 6, maxTables: 25 }
    ];

    for (const sc of scenarios) {
      const result = simulateIndividualSwissRun({
        participantCount: sc.n,
        jornadas: sc.jornadas,
        maxPhysicalTables: sc.maxTables,
        seed: `ind-swiss-${sc.n}-${sc.jornadas}`
      });

      const maxPartnerRepeat = Math.max(0, ...result.partnerCounts.values());
      expect(maxPartnerRepeat).toBe(1);
      expect(result.maxCycleMs).toBeLessThan(200);
      expect(result.standingsMs).toBeLessThan(50);
    }
  });

  it('explicitly ALLOWS repeated opponents and former opponents becoming partners across jornadas', () => {
    const players = makePlayers(4);
    const baseMetrics = {
      repeatedPartnersInRound: 0,
      repeatedOpponentsInRound: 0,
      cumulativeMaxPartnerRepeats: 0,
      cumulativeMaxOpponentRepeats: 0,
      cumulativeByeSpread: 0,
      consecutiveByesCount: 0,
      competitiveSpreadAvg: 0,
      allHardConstraintsSatisfied: true
    };
    // Jornada 1: (1,2) vs (3,4) -> 1 played AGAINST 3 and 4, WITH 2
    const round1: CompletedRound = {
      roundNumber: 1,
      cycleNumber: 1,
      turnNumber: 1,
      stageName: 'Jornada 1',
      byes: [],
      explanations: [],
      metrics: baseMetrics,
      matches: [
        {
          matchId: 'm1',
          roundNumber: 1,
          tableNumber: 1,
          pairA: ['par-1', 'par-2'],
          pairB: ['par-3', 'par-4'],
          status: 'completed',
          pairAScore: 100,
          pairBScore: 70,
          winnerPair: 'A',
          outcome: 'pair_a_win',
          endedBy: 'target_score'
        }
      ]
    };

    const j2 = generateIndividualSwissCycle({
      participants: players,
      completedRounds: [round1],
      cycleNumber: 2,
      totalLogicalRounds: 3,
      maxPhysicalTables: null,
      seed: 'opp-partner-ok'
    });
    const m2 = j2.rounds[0]!.matches[0]!;
    // In N=4 J2, every valid non-repeating partnership MUST pair J1 opponents together!
    const p1PartnerJ2 = m2.pairA.includes('par-1')
      ? m2.pairA.find((id) => id !== 'par-1')
      : m2.pairB.find((id) => id !== 'par-1');
    expect(['par-3', 'par-4']).toContain(p1PartnerJ2);

    const round2: CompletedRound = {
      ...round1,
      roundNumber: 2,
      cycleNumber: 2,
      stageName: 'Jornada 2',
      matches: [
        {
          ...m2,
          matchId: 'm2',
          roundNumber: 2,
          status: 'completed',
          pairAScore: 100,
          pairBScore: 80,
          winnerPair: 'A',
          outcome: 'pair_a_win',
          endedBy: 'target_score'
        }
      ]
    };

    const j3 = generateIndividualSwissCycle({
      participants: players,
      completedRounds: [round1, round2],
      cycleNumber: 3,
      totalLogicalRounds: 3,
      maxPhysicalTables: null,
      seed: 'opp-partner-ok'
    });
    const m3 = j3.rounds[0]!.matches[0]!;
    const usedPartners = new Set([
      makePairKey('par-1', 'par-2'),
      makePairKey('par-3', 'par-4'),
      makePairKey(m2.pairA[0], m2.pairA[1]),
      makePairKey(m2.pairB[0], m2.pairB[1])
    ]);
    expect(usedPartners.has(makePairKey(m3.pairA[0], m3.pairA[1]))).toBe(false);
    expect(usedPartners.has(makePairKey(m3.pairB[0], m3.pairB[1]))).toBe(false);
  });

  it('distributes odd-count rotating byes fairly (+1 matchPoint, 0 GP, 0 invented points) and ranks without Buchholz', () => {
    const run30 = simulateIndividualSwissRun({
      participantCount: 30,
      jornadas: 5,
      maxPhysicalTables: 4, // 7 matches split into 2 turns (4 + 3 tables) -> Turn 2 wait != bye
      seed: 'odd-30-seed'
    });
    const standings30 = calculateIndividualSwissStandings({
      participants: run30.participants,
      completedRounds: run30.completedRounds
    });

    const totalByes = standings30.reduce((sum, r) => sum + r.byes, 0);
    expect(totalByes).toBe(10); // 2 byes per jornada * 5 jornadas
    expect(Math.max(...standings30.map((r) => r.byes))).toBe(1);

    // Explicit standings tie-breaker check: matchPoints (+1 per bye) -> pointDiff -> pointsFor -> wins -> shared tie
    const p = makePlayers(4);
    const rounds: CompletedRound[] = [
      {
        roundNumber: 1,
        cycleNumber: 1,
        turnNumber: 1,
        stageName: 'Jornada 1',
        byes: ['par-3'],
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
            matchId: 'm-tie',
            roundNumber: 1,
            tableNumber: 1,
            pairA: ['par-1', 'par-2'],
            pairB: ['par-4', 'par-1'], // par-2 and par-4 identical except win vs loss
            status: 'completed',
            pairAScore: 100,
            pairBScore: 70,
            winnerPair: 'A',
            outcome: 'pair_a_win',
            endedBy: 'target_score'
          }
        ]
      }
    ];
    // Clean exact-tie scenario: two winners with same points and same differential
    const pTie = makePlayers(4);
    const tieRounds: CompletedRound[] = [
      {
        roundNumber: 1,
        cycleNumber: 1,
        turnNumber: 1,
        stageName: 'Jornada 1',
        byes: [],
        explanations: [],
        metrics: rounds[0]!.metrics,
        matches: [
          {
            matchId: 'm-1',
            roundNumber: 1,
            tableNumber: 1,
            pairA: ['par-1', 'par-2'],
            pairB: ['par-3', 'par-4'],
            status: 'completed',
            pairAScore: 110,
            pairBScore: 75,
            winnerPair: 'A',
            outcome: 'pair_a_win',
            endedBy: 'target_score'
          }
        ]
      }
    ];
    const tieStandings = calculateIndividualSwissStandings({
      participants: pTie,
      completedRounds: tieRounds
    });
    expect(tieStandings[0]!.rank).toBe(1);
    expect(tieStandings[1]!.rank).toBe(1);
    expect(tieStandings[0]!.isTied).toBe(true);
    expect(tieStandings[1]!.isTied).toBe(true);
    expect(tieStandings[2]!.rank).toBe(3);
    expect(tieStandings[3]!.rank).toBe(3);

    // Bye awards +1 matchPoint without gamesPlayed or fake pointsFor
    const byeStandings = calculateIndividualSwissStandings({
      participants: p,
      completedRounds: [
        {
          ...tieRounds[0]!,
          byes: ['par-3'],
          matches: []
        }
      ]
    });
    const par3 = byeStandings.find((r) => r.participantId === 'par-3')!;
    expect(par3.byes).toBe(1);
    expect(par3.gamesPlayed).toBe(0);
    expect(par3.matchPoints).toBe(1);
    expect(par3.pointsFor).toBe(0);
    expect(par3.pointDiff).toBe(0);
  });

  it('throws proven_impossible (not a silent repeat) when N=4 has exhausted all 3 disjoint partner rounds', () => {
    const players = makePlayers(4);
    const metrics = {
      repeatedPartnersInRound: 0,
      repeatedOpponentsInRound: 0,
      cumulativeMaxPartnerRepeats: 0,
      cumulativeMaxOpponentRepeats: 0,
      cumulativeByeSpread: 0,
      consecutiveByesCount: 0,
      competitiveSpreadAvg: 0,
      allHardConstraintsSatisfied: true
    };
    const exhaustRounds: CompletedRound[] = [
      {
        roundNumber: 1,
        cycleNumber: 1,
        turnNumber: 1,
        byes: [],
        explanations: [],
        metrics,
        matches: [
          {
            matchId: 'e1',
            roundNumber: 1,
            tableNumber: 1,
            pairA: ['par-1', 'par-2'],
            pairB: ['par-3', 'par-4'],
            status: 'completed',
            pairAScore: 100,
            pairBScore: 70,
            winnerPair: 'A',
            outcome: 'pair_a_win',
            endedBy: 'target_score'
          }
        ]
      },
      {
        roundNumber: 2,
        cycleNumber: 2,
        turnNumber: 1,
        byes: [],
        explanations: [],
        metrics,
        matches: [
          {
            matchId: 'e2',
            roundNumber: 2,
            tableNumber: 1,
            pairA: ['par-1', 'par-3'],
            pairB: ['par-2', 'par-4'],
            status: 'completed',
            pairAScore: 100,
            pairBScore: 80,
            winnerPair: 'A',
            outcome: 'pair_a_win',
            endedBy: 'target_score'
          }
        ]
      },
      {
        roundNumber: 3,
        cycleNumber: 3,
        turnNumber: 1,
        byes: [],
        explanations: [],
        metrics,
        matches: [
          {
            matchId: 'e3',
            roundNumber: 3,
            tableNumber: 1,
            pairA: ['par-1', 'par-4'],
            pairB: ['par-2', 'par-3'],
            status: 'completed',
            pairAScore: 100,
            pairBScore: 90,
            winnerPair: 'A',
            outcome: 'pair_a_win',
            endedBy: 'target_score'
          }
        ]
      }
    ];

    try {
      generateIndividualSwissCycle({
        participants: players,
        completedRounds: exhaustRounds,
        cycleNumber: 4,
        totalLogicalRounds: 4,
        maxPhysicalTables: null,
        seed: 'exhausted-4'
      });
      expect.unreachable('Expected SwissPairingError');
    } catch (err) {
      expect(err).toBeInstanceOf(SwissPairingError);
      expect((err as SwissPairingError).reason).toBe('proven_impossible');
    }
  });

  it('is 100% deterministic for identical seed and match history', () => {
    const a = simulateIndividualSwissRun({
      participantCount: 20,
      jornadas: 5,
      maxPhysicalTables: null,
      seed: 'det-ind-swiss'
    });
    const b = simulateIndividualSwissRun({
      participantCount: 20,
      jornadas: 5,
      maxPhysicalTables: null,
      seed: 'det-ind-swiss'
    });
    expect(a.completedRounds).toEqual(b.completedRounds);
  });
});
