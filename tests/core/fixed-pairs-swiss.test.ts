import { describe, expect, it } from 'vitest';
import {
  calculateFixedPairStandings,
  formatFixedPairDisplayName,
  generateFixedPairsSwissCycle,
  getFixedPairsFormatAvailability,
  getSwissRoundsPlan,
  resolveFixedPairChampion,
  SeededRng,
  SwissPairingError,
  type CompletedRound,
  type FixedPair,
  type Participant,
  type RecordedMatch
} from '../../src/core/index.js';

function makeParticipantsAndPairs(pairCount: number): {
  participants: Participant[];
  pairs: FixedPair[];
} {
  const participants: Participant[] = [];
  const pairs: FixedPair[] = [];

  for (let i = 1; i <= pairCount; i += 1) {
    const p1Idx = (i - 1) * 2 + 1;
    const p2Idx = (i - 1) * 2 + 2;
    const p1: Participant = {
      id: `p${p1Idx}`,
      playerId: `pl${p1Idx}`,
      number: p1Idx,
      displayName: `Jugador ${p1Idx}`,
      status: 'active',
      withdrawnAfterRound: null
    };
    const p2: Participant = {
      id: `p${p2Idx}`,
      playerId: `pl${p2Idx}`,
      number: p2Idx,
      displayName: `Jugador ${p2Idx}`,
      status: 'active',
      withdrawnAfterRound: null
    };
    participants.push(p1, p2);
    pairs.push({
      id: `pair-${i}`,
      number: i,
      playerIds: [p1.id, p2.id],
      displayName: formatFixedPairDisplayName(p1.displayName, p2.displayName),
      status: 'active'
    });
  }

  return { participants, pairs };
}

function emptyMetrics() {
  return {
    repeatedPartnersInRound: 0,
    repeatedOpponentsInRound: 0,
    cumulativeMaxPartnerRepeats: 0,
    cumulativeMaxOpponentRepeats: 0,
    cumulativeByeSpread: 0,
    consecutiveByesCount: 0,
    competitiveSpreadAvg: 0,
    allHardConstraintsSatisfied: true
  };
}

function simulateFullSwissTournament(input: {
  pairCount: number;
  totalLogicalRounds: number;
  maxPhysicalTables: number | null;
  seed: string;
  outcomeMode?: 'random' | 'draw_heavy' | 'top_seed_wins';
}): {
  pairs: FixedPair[];
  participants: Participant[];
  completedRounds: CompletedRound[];
} {
  const { pairs, participants } = makeParticipantsAndPairs(input.pairCount);
  const completedRounds: CompletedRound[] = [];
  const rng = new SeededRng(`${input.seed}::sim-outcomes`);
  let seqRound = 1;

  for (let cycle = 1; cycle <= input.totalLogicalRounds; cycle += 1) {
    const generated = generateFixedPairsSwissCycle({
      pairs,
      participants,
      completedRounds,
      cycleNumber: cycle,
      totalLogicalRounds: input.totalLogicalRounds,
      maxPhysicalTables: input.maxPhysicalTables,
      seed: input.seed,
      startingSequentialRoundNumber: seqRound
    });

    for (const round of generated.rounds) {
      const recordedMatches: RecordedMatch[] = round.matches.map((m, idx) => {
        let pairAScore = 104;
        let pairBScore = 76;
        let winnerPair: 'A' | 'B' | null = 'A';
        let outcome: RecordedMatch['outcome'] = 'pair_a_win';
        let endedBy: RecordedMatch['endedBy'] = 'target_score';

        if (input.outcomeMode === 'draw_heavy' && (cycle + idx) % 3 === 0) {
          pairAScore = 72;
          pairBScore = 72;
          winnerPair = null;
          outcome = 'draw';
          endedBy = 'time_expired';
        } else if (input.outcomeMode === 'top_seed_wins') {
          const numA = Number((m.pairAId ?? 'pair-99').replace('pair-', ''));
          const numB = Number((m.pairBId ?? 'pair-99').replace('pair-', ''));
          if (numB < numA) {
            pairAScore = 68;
            pairBScore = 102;
            winnerPair = 'B';
            outcome = 'pair_b_win';
          }
        } else if (rng.nextInt(10) === 0) {
          pairAScore = 70;
          pairBScore = 70;
          winnerPair = null;
          outcome = 'draw';
          endedBy = 'time_expired';
        } else if (rng.nextInt(2) === 1) {
          pairAScore = 65 + rng.nextInt(30);
          pairBScore = 100 + rng.nextInt(15);
          winnerPair = 'B';
          outcome = 'pair_b_win';
        }

        return {
          ...m,
          matchId: `m-${seqRound}-${idx + 1}`,
          roundNumber: round.roundNumber,
          status: 'completed',
          pairAScore,
          pairBScore,
          winnerPair,
          outcome,
          endedBy
        };
      });

      completedRounds.push({
        roundNumber: round.roundNumber,
        phase: round.phase ?? 'regular',
        stageName: round.stageName ?? `Jornada ${cycle}`,
        ...(round.cycleNumber !== undefined ? { cycleNumber: round.cycleNumber } : {}),
        ...(round.turnNumber !== undefined ? { turnNumber: round.turnNumber } : {}),
        matches: recordedMatches,
        byes: round.byes,
        ...(round.byePairIds !== undefined ? { byePairIds: round.byePairIds } : {}),
        metrics: round.metrics,
        explanations: round.explanations
      });
      seqRound += 1;
    }
  }

  return { pairs, participants, completedRounds };
}

function assertSwissInvariants(
  pairs: readonly FixedPair[],
  completedRounds: readonly CompletedRound[],
  maxPhysicalTables: number | null
): void {
  const seenOpponents = new Set<string>();
  const byeCounts = new Map<string, number>(pairs.map((p) => [p.id, 0]));
  const cyclesWithBye = new Set<number>();

  for (const round of completedRounds) {
    if (maxPhysicalTables !== null) {
      expect(round.matches.length).toBeLessThanOrEqual(maxPhysicalTables);
    }

    const busyPairs = new Set<string>();
    const busyPlayers = new Set<string>();
    for (const m of round.matches) {
      const a = m.pairAId!;
      const b = m.pairBId!;
      expect(a).not.toBe(b);
      expect(busyPairs.has(a)).toBe(false);
      expect(busyPairs.has(b)).toBe(false);
      busyPairs.add(a);
      busyPairs.add(b);

      for (const pid of [...m.pairA, ...m.pairB]) {
        expect(busyPlayers.has(pid)).toBe(false);
        busyPlayers.add(pid);
      }

      const key = a < b ? `${a}::${b}` : `${b}::${a}`;
      expect(seenOpponents.has(key), `Repeated opponent ${key} in round ${round.roundNumber}`).toBe(
        false
      );
      seenOpponents.add(key);
    }

    for (const byeId of round.byePairIds ?? []) {
      expect(busyPairs.has(byeId)).toBe(false);
      const cycleKey = round.cycleNumber ?? round.roundNumber;
      expect(cyclesWithBye.has(cycleKey)).toBe(false);
      cyclesWithBye.add(cycleKey);
      byeCounts.set(byeId, (byeCounts.get(byeId) ?? 0) + 1);
    }
  }

  const counts = [...byeCounts.values()];
  if (pairs.length % 2 === 0) {
    expect(Math.max(...counts)).toBe(0);
  } else {
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  }
}

describe('Fixed Pairs Swiss Engine & Adjusted Buchholz (TDD)', () => {
  it('computes recommended rounds and realistic bounds, rejecting fewer than 4 pairs', () => {
    expect(() => getSwissRoundsPlan(2)).toThrow();
    expect(() => getSwissRoundsPlan(3)).toThrow();

    expect(getSwissRoundsPlan(4)).toEqual({ minRounds: 2, recommendedRounds: 3, maxRounds: 3 });
    expect(getSwissRoundsPlan(6)).toEqual({ minRounds: 2, recommendedRounds: 3, maxRounds: 5 });
    expect(getSwissRoundsPlan(8)).toEqual({ minRounds: 2, recommendedRounds: 3, maxRounds: 5 });
    expect(getSwissRoundsPlan(9)).toEqual({ minRounds: 2, recommendedRounds: 4, maxRounds: 6 });
    expect(getSwissRoundsPlan(16)).toEqual({ minRounds: 2, recommendedRounds: 4, maxRounds: 6 });
    expect(getSwissRoundsPlan(17)).toEqual({ minRounds: 2, recommendedRounds: 5, maxRounds: 7 });
    expect(getSwissRoundsPlan(30)).toEqual({ minRounds: 2, recommendedRounds: 5, maxRounds: 7 });
    expect(getSwissRoundsPlan(33)).toEqual({ minRounds: 2, recommendedRounds: 6, maxRounds: 8 });
  });

  it('enables swiss from 4+ pairs and recommends it from 7+ pairs while keeping round robin defaults', () => {
    const for3 = getFixedPairsFormatAvailability(3);
    const swiss3 = for3.find((f) => f.format === 'swiss');
    expect(swiss3?.available).toBe(false);

    const for5 = getFixedPairsFormatAvailability(5);
    expect(for5.find((f) => f.format === 'round_robin')?.recommended).toBe(true);
    expect(for5.find((f) => f.format === 'swiss')?.available).toBe(true);
    expect(for5.find((f) => f.format === 'swiss')?.recommended).toBe(false);

    const for8 = getFixedPairsFormatAvailability(8);
    expect(for8.find((f) => f.format === 'swiss')?.available).toBe(true);
    expect(for8.find((f) => f.format === 'swiss')?.recommended).toBe(true);
    expect(for8.find((f) => f.format === 'single_elimination')?.available).toBe(false);
  });

  it('is 100% deterministic for Cycle 1 and progressive cycles across sizes, byes, draws, and physical table limits', () => {
    const matrix: Array<{ pairCount: number; rounds: number; tables: number | null; seed: string }> = [
      { pairCount: 4, rounds: 3, tables: null, seed: 'swiss-4' },
      { pairCount: 5, rounds: 4, tables: 1, seed: 'swiss-5-t1' },
      { pairCount: 7, rounds: 4, tables: 2, seed: 'swiss-7-t2' },
      { pairCount: 8, rounds: 5, tables: 3, seed: 'swiss-8-t3' },
      { pairCount: 9, rounds: 4, tables: null, seed: 'swiss-9' },
      { pairCount: 12, rounds: 4, tables: 4, seed: 'swiss-12-t4' },
      { pairCount: 16, rounds: 5, tables: null, seed: 'swiss-16' },
      { pairCount: 20, rounds: 5, tables: 6, seed: 'swiss-20-t6' },
      { pairCount: 30, rounds: 5, tables: null, seed: 'swiss-30' }
    ];

    for (const scenario of matrix) {
      const runA = simulateFullSwissTournament({
        pairCount: scenario.pairCount,
        totalLogicalRounds: scenario.rounds,
        maxPhysicalTables: scenario.tables,
        seed: scenario.seed,
        outcomeMode: scenario.pairCount % 2 === 1 ? 'draw_heavy' : 'random'
      });
      const runB = simulateFullSwissTournament({
        pairCount: scenario.pairCount,
        totalLogicalRounds: scenario.rounds,
        maxPhysicalTables: scenario.tables,
        seed: scenario.seed,
        outcomeMode: scenario.pairCount % 2 === 1 ? 'draw_heavy' : 'random'
      });

      expect(runA.completedRounds.map((r) => r.matches)).toEqual(
        runB.completedRounds.map((r) => r.matches)
      );
      assertSwissInvariants(runA.pairs, runA.completedRounds, scenario.tables);

      const standings = calculateFixedPairStandings({
        pairs: runA.pairs,
        participants: runA.participants,
        completedRounds: runA.completedRounds,
        scoringMode: 'swiss'
      });
      if (scenario.pairCount % 2 === 1) {
        const byesList = standings.map((s) => s.byes);
        expect(Math.max(...byesList) - Math.min(...byesList)).toBeLessThanOrEqual(1);
        for (const row of standings) {
          expect(row.gamesPlayed).toBe(scenario.rounds - row.byes);
          expect(row.matchPoints).toBeCloseTo(row.wins + 0.5 * row.draws + row.byes, 2);
        }
      }
    }
  });

  it('pairs Round 2+ coherently by current standings without repeating Cycle 1 opponents', () => {
    const { pairs, participants } = makeParticipantsAndPairs(8);
    const c1 = generateFixedPairsSwissCycle({
      pairs,
      participants,
      completedRounds: [],
      cycleNumber: 1,
      totalLogicalRounds: 3,
      maxPhysicalTables: null,
      seed: 'coherence-seed'
    });

    const round1: CompletedRound = {
      roundNumber: 1,
      phase: 'regular',
      stageName: 'Jornada 1',
      cycleNumber: 1,
      turnNumber: 1,
      matches: c1.rounds[0]!.matches.map((m, idx) => ({
        ...m,
        matchId: `c1-m${idx}`,
        roundNumber: 1,
        status: 'completed',
        pairAScore: 105,
        pairBScore: 60,
        winnerPair: 'A',
        outcome: 'pair_a_win',
        endedBy: 'target_score'
      })),
      byes: [],
      byePairIds: [],
      metrics: emptyMetrics(),
      explanations: []
    };

    const winners = new Set(c1.rounds[0]!.matches.map((m) => m.pairAId!));
    const c2 = generateFixedPairsSwissCycle({
      pairs,
      participants,
      completedRounds: [round1],
      cycleNumber: 2,
      totalLogicalRounds: 3,
      maxPhysicalTables: null,
      seed: 'coherence-seed'
    });

    // Every winner (1 pt) should play another winner (1 pt), and every loser (0 pts) another loser
    for (const m of c2.rounds[0]!.matches) {
      expect(winners.has(m.pairAId!)).toBe(winners.has(m.pairBId!));
    }
  });

  it('completes 6-pair 5-round Swiss tournaments reliably using lookahead without hitting K3,3 traps', () => {
    const seeds = ['six-a', 'six-b', 'six-c', 'six-d', 'six-e'];
    const modes: Array<'random' | 'draw_heavy' | 'top_seed_wins'> = [
      'random',
      'draw_heavy',
      'top_seed_wins'
    ];

    for (const seed of seeds) {
      for (const outcomeMode of modes) {
        const result = simulateFullSwissTournament({
          pairCount: 6,
          totalLogicalRounds: 5,
          maxPhysicalTables: null,
          seed,
          outcomeMode
        });
        assertSwissInvariants(result.pairs, result.completedRounds, null);
        // 6 pairs x 5 rounds = all 15 unique pairs played once each
        expect(result.completedRounds.flatMap((r) => r.matches)).toHaveLength(15);
      }
    }
  });

  it('distinguishes proven mathematical impossibility (K3,3 trap at N=6 Round 4) from search budget exhaustion', () => {
    const { pairs, participants } = makeParticipantsAndPairs(6);
    const makeMatch = (
      roundNumber: number,
      tableNumber: number,
      idxA: number,
      idxB: number
    ): RecordedMatch => {
      const a = pairs[idxA]!;
      const b = pairs[idxB]!;
      return {
        matchId: `k33-r${roundNumber}-t${tableNumber}`,
        roundNumber,
        tableNumber,
        pairA: [...a.playerIds],
        pairB: [...b.playerIds],
        pairAId: a.id,
        pairBId: b.id,
        status: 'completed',
        pairAScore: 100,
        pairBScore: 70,
        winnerPair: 'A',
        outcome: 'pair_a_win',
        endedBy: 'target_score'
      };
    };

    // Group X = {0,1,2} vs Group Y = {3,4,5}: all 9 cross-edges exhausted across Rounds 1-3!
    // Unplayed edges form K3(X) + K3(Y) -> two odd components of size 3 -> Round 4 is mathematically impossible.
    const k33Rounds: CompletedRound[] = [
      {
        roundNumber: 1,
        phase: 'regular',
        stageName: 'Jornada 1',
        cycleNumber: 1,
        turnNumber: 1,
        matches: [makeMatch(1, 1, 0, 3), makeMatch(1, 2, 1, 4), makeMatch(1, 3, 2, 5)],
        byes: [],
        byePairIds: [],
        metrics: emptyMetrics(),
        explanations: []
      },
      {
        roundNumber: 2,
        phase: 'regular',
        stageName: 'Jornada 2',
        cycleNumber: 2,
        turnNumber: 1,
        matches: [makeMatch(2, 1, 0, 4), makeMatch(2, 2, 1, 5), makeMatch(2, 3, 2, 3)],
        byes: [],
        byePairIds: [],
        metrics: emptyMetrics(),
        explanations: []
      },
      {
        roundNumber: 3,
        phase: 'regular',
        stageName: 'Jornada 3',
        cycleNumber: 3,
        turnNumber: 1,
        matches: [makeMatch(3, 1, 0, 5), makeMatch(3, 2, 1, 3), makeMatch(3, 3, 2, 4)],
        byes: [],
        byePairIds: [],
        metrics: emptyMetrics(),
        explanations: []
      }
    ];

    let caughtImpossible: unknown = null;
    try {
      generateFixedPairsSwissCycle({
        pairs,
        participants,
        completedRounds: k33Rounds,
        cycleNumber: 4,
        totalLogicalRounds: 5,
        maxPhysicalTables: null,
        seed: 'k33-proof'
      });
    } catch (err) {
      caughtImpossible = err;
    }

    expect(caughtImpossible).toBeInstanceOf(SwissPairingError);
    expect((caughtImpossible as SwissPairingError).reason).toBe('proven_impossible');

    // Now test search_limit_exceeded on a solvable graph when maxSearchNodes is exhausted (= 1)
    let caughtLimit: unknown = null;
    try {
      generateFixedPairsSwissCycle({
        pairs,
        participants,
        completedRounds: [k33Rounds[0]!],
        cycleNumber: 2,
        totalLogicalRounds: 5,
        maxPhysicalTables: null,
        seed: 'limit-test',
        maxSearchNodes: 1
      });
    } catch (err) {
      caughtLimit = err;
    }

    expect(caughtLimit).toBeInstanceOf(SwissPairingError);
    expect((caughtLimit as SwissPairingError).reason).toBe('search_limit_exceeded');
  });

  it('computes adjusted Buchholz (virtual opponent = average of real opponents) and resolves Swiss tiebreaks cleanly', () => {
    const { pairs, participants } = makeParticipantsAndPairs(5);
    const pairByIdx = (i: number) => pairs[i]!;

    const makeRecorded = (
      roundNumber: number,
      tableNumber: number,
      idxA: number,
      idxB: number,
      scoreA: number,
      scoreB: number
    ): RecordedMatch => {
      const a = pairByIdx(idxA);
      const b = pairByIdx(idxB);
      return {
        matchId: `buch-r${roundNumber}-t${tableNumber}`,
        roundNumber,
        tableNumber,
        pairA: [...a.playerIds],
        pairB: [...b.playerIds],
        pairAId: a.id,
        pairBId: b.id,
        status: 'completed',
        pairAScore: scoreA,
        pairBScore: scoreB,
        winnerPair: scoreA === scoreB ? null : scoreA > scoreB ? 'A' : 'B',
        outcome: scoreA === scoreB ? 'draw' : scoreA > scoreB ? 'pair_a_win' : 'pair_b_win',
        endedBy: scoreA === scoreB ? 'time_expired' : 'target_score'
      };
    };

    // Round 1: P0 beats P1 (100-70), P2 beats P3 (100-70), P4 BYE (+1 pt)
    // Round 2: P0 beats P4 (100-80), P2 beats P1 (100-80), P3 BYE (+1 pt)
    // Scores after R2:
    // P0 = 2 pts (opponents P1[0] + P4[1] -> Buch = 1)
    // P2 = 2 pts (opponents P3[1] + P1[0] -> Buch = 1) -> tie on pts, buch, check diff
    // P4 = 1 pt (bye + loss to P0[2] -> realSum=2, realCount=1, adjusted = 2 + 1*(2/1) = 4)
    // P3 = 1 pt (bye + loss to P2[2] -> adjusted = 4)
    const completedRounds: CompletedRound[] = [
      {
        roundNumber: 1,
        phase: 'regular',
        stageName: 'Jornada 1',
        cycleNumber: 1,
        turnNumber: 1,
        matches: [makeRecorded(1, 1, 0, 1, 100, 70), makeRecorded(1, 2, 2, 3, 100, 70)],
        byes: [...pairByIdx(4).playerIds],
        byePairIds: [pairByIdx(4).id],
        metrics: emptyMetrics(),
        explanations: []
      },
      {
        roundNumber: 2,
        phase: 'regular',
        stageName: 'Jornada 2',
        cycleNumber: 2,
        turnNumber: 1,
        matches: [makeRecorded(2, 1, 0, 4, 100, 80), makeRecorded(2, 2, 2, 1, 100, 80)],
        byes: [...pairByIdx(3).playerIds],
        byePairIds: [pairByIdx(3).id],
        metrics: emptyMetrics(),
        explanations: []
      }
    ];

    const swissStandings = calculateFixedPairStandings({
      pairs,
      participants,
      completedRounds,
      scoringMode: 'swiss'
    });

    const p0 = swissStandings.find((r) => r.pairId === pairByIdx(0).id)!;
    const p2 = swissStandings.find((r) => r.pairId === pairByIdx(2).id)!;
    const p4 = swissStandings.find((r) => r.pairId === pairByIdx(4).id)!;

    expect(p4.byes).toBe(1);
    expect(p4.gamesPlayed).toBe(1);
    expect(p4.wins).toBe(0);
    expect(p4.matchPoints).toBe(1);
    expect(p4.buchholz).toBe(4);
    expect(p0.matchPoints).toBe(2);
    expect(p0.buchholz).toBe(1);
    expect(p2.matchPoints).toBe(2);
    expect(p2.buchholz).toBe(1);
    // P0 pointDiff = +50 (+30,+20) == P2 pointDiff = +50 (+30,+20) and both pointsFor = 200 -> MUST be tied!
    expect(p0.rank).toBe(1);
    expect(p2.rank).toBe(1);
    expect(p0.isTied).toBe(true);
    expect(p2.isTied).toBe(true);

    const champSummary = resolveFixedPairChampion(swissStandings, 'shared_title', 'es');
    expect(champSummary?.isSharedTitle).toBe(true);
    expect(champSummary?.champions).toHaveLength(2);

    // Round Robin default MUST remain unchanged (no bye point, no buchholz required)
    const rrStandings = calculateFixedPairStandings({
      pairs,
      participants,
      completedRounds
    });
    const rrP4 = rrStandings.find((r) => r.pairId === pairByIdx(4).id)!;
    expect(rrP4.matchPoints).toBe(0);
    expect(rrP4.buchholz).toBeUndefined();
  });
});
