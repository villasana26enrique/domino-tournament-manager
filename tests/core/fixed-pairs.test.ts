import { describe, expect, it } from 'vitest';
import {
  calculateFixedPairStandings,
  drawRandomFixedPairs,
  formatFixedPairDisplayName,
  generateFixedPairsRoundRobinSchedule,
  generateFixedPairsRules,
  getFixedPairsFormatAvailability,
  parseFixedPairsBulkInput,
  resolveFixedPairChampion,
  validateFixedPairsSchedule,
  DEFAULT_TOURNAMENT_CONFIG,
  type CompletedRound,
  type FixedPair,
  type Participant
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

describe('Fixed Pairs Core Engine', () => {
  it('exposes Round Robin and Swiss (4+ pairs) as available while keeping Single Elimination disabled', () => {
    const formats = getFixedPairsFormatAvailability();
    const rr = formats.find((f) => f.format === 'round_robin');
    const swiss = formats.find((f) => f.format === 'swiss');
    const elim = formats.find((f) => f.format === 'single_elimination');

    expect(rr?.available).toBe(true);
    expect(rr?.recommended).toBe(true);
    expect(swiss?.available).toBe(true);
    expect(elim?.available).toBe(false);

    expect(getFixedPairsFormatAvailability(3).find((f) => f.format === 'swiss')?.available).toBe(
      false
    );
  });

  it('generates conflict-free Round Robin schedules with N*(N-1)/2 matchups across N = 2, 3, 4, 5, 6, 8 pairs', () => {
    for (const pairCount of [2, 3, 4, 5, 6, 8]) {
      const { pairs } = makeParticipantsAndPairs(pairCount);
      const schedule = generateFixedPairsRoundRobinSchedule({
        pairs,
        maxPhysicalTables: null,
        seed: `rr-seed-${pairCount}`,
        roundDurationSeconds: 1500,
        transitionMinutesBetweenRounds: 5
      });

      const expectedMatches = (pairCount * (pairCount - 1)) / 2;
      expect(schedule.totalMatches).toBe(expectedMatches);
      expect(schedule.byesPerCycle).toBe(pairCount % 2 === 1 ? 1 : 0);

      const violations = validateFixedPairsSchedule(pairs, schedule, null);
      expect(violations).toEqual([]);

      // Deterministic for the same seed
      const repeat = generateFixedPairsRoundRobinSchedule({
        pairs,
        maxPhysicalTables: null,
        seed: `rr-seed-${pairCount}`,
        roundDurationSeconds: 1500,
        transitionMinutesBetweenRounds: 5
      });
      expect(repeat.rounds).toEqual(schedule.rounds);
    }
  });

  it('splits cycles into consecutive turns when physical tables cap is tighter than floor(N/2)', () => {
    const { pairs } = makeParticipantsAndPairs(6); // 3 matches per logical cycle, 15 total
    const schedule = generateFixedPairsRoundRobinSchedule({
      pairs,
      maxPhysicalTables: 2,
      seed: 'cap-2-tables',
      roundDurationSeconds: 1200,
      transitionMinutesBetweenRounds: 5
    });

    expect(schedule.totalMatches).toBe(15);
    expect(schedule.logicalRoundsCount).toBe(5);
    expect(schedule.tablesPerTurn).toBe(2);
    // Each of the 5 cycles requires ceil(3 / 2) = 2 turns -> 10 total turns
    expect(schedule.totalTurns).toBe(10);
    expect(schedule.rounds[0]?.stageName).toBe('Jornada 1 · Turno 1');
    expect(schedule.rounds[1]?.stageName).toBe('Jornada 1 · Turno 2');
    expect(schedule.rounds.every((r) => r.matches.length <= 2)).toBe(true);
    expect(validateFixedPairsSchedule(pairs, schedule, 2)).toEqual([]);

    // Also test odd N (5 pairs) capped at 1 table -> 10 turns, each pair gets 1 bye
    const { pairs: fivePairs } = makeParticipantsAndPairs(5);
    const scheduleOdd = generateFixedPairsRoundRobinSchedule({
      pairs: fivePairs,
      maxPhysicalTables: 1,
      seed: 'odd-cap-1',
      roundDurationSeconds: 1200,
      transitionMinutesBetweenRounds: 5
    });
    expect(scheduleOdd.totalMatches).toBe(10);
    expect(scheduleOdd.totalTurns).toBe(10);
    expect(validateFixedPairsSchedule(fivePairs, scheduleOdd, 1)).toEqual([]);
  });

  it('parses bulk pair input cleanly and enforces valid pair formation', () => {
    const parsed = parseFixedPairsBulkInput('José / Pedro\n  Luis / Carlos \n\nMiguel - Ramón');
    expect(parsed).toEqual([
      ['José', 'Pedro'],
      ['Luis', 'Carlos'],
      ['Miguel', 'Ramón']
    ]);

    expect(() => parseFixedPairsBulkInput('SoloUnJugador')).toThrow();
    expect(() => parseFixedPairsBulkInput('Ana / ana')).toThrow();
  });

  it('performs reproducible seeded random draws for even active players >= 4', () => {
    const { participants } = makeParticipantsAndPairs(4); // 8 players

    const drawA1 = drawRandomFixedPairs({ participants, seed: 'draw-seed-1' });
    const drawA2 = drawRandomFixedPairs({ participants, seed: 'draw-seed-1' });
    const drawB = drawRandomFixedPairs({ participants, seed: 'draw-seed-999' });

    expect(drawA1).toHaveLength(4);
    expect(drawA1).toEqual(drawA2);

    const assignedIds = drawA1.flatMap((p) => p.playerIds);
    expect(new Set(assignedIds).size).toBe(8);
    expect(drawB.map((p) => p.playerIds)).not.toEqual(drawA1.map((p) => p.playerIds));

    // Odd player count fails
    expect(() =>
      drawRandomFixedPairs({ participants: participants.slice(0, 5), seed: 'odd' })
    ).toThrow(/par/i);

    // Fewer than 4 players fails
    expect(() =>
      drawRandomFixedPairs({ participants: participants.slice(0, 2), seed: 'small' })
    ).toThrow();
  });

  it('computes team standings (1 / 0.5 / 0) and resolves tie-breakers cleanly up to head-to-head', () => {
    const { participants, pairs } = makeParticipantsAndPairs(3);
    // Pair 1 & Pair 2 finish 1W 1D = 1.5 pts; identical pointDiff (+10) & pointsFor (165),
    // resolved by Pair 2 winning their direct matchup over Pair 1? Wait: if they drew directly, tie;
    // make Pair 1 win vs Pair 2 (100-90), lose vs Pair 3 (60-70) -> Pair 1: 1W 1L = 1 pt, diff 0, PF 160
    // Make Pair 2 lose vs Pair 1 (90-100), win vs Pair 3 (80-60) -> Pair 2: 1W 1L = 1 pt, diff +10, PF 170
    // Instead test Head-to-Head specifically:
    // Match 1: Pair 1 beat Pair 2 (100-80) -> P1 +20, P2 -20
    // Match 2: Pair 2 beat Pair 3 (100-70) -> P2 +30 (total +10, PF 180), P3 -30
    // Match 3: Pair 3 beat Pair 1 (90-80)  -> P3 +10 (diff -20), P1 -10 (total +10, PF 180)
    // Now P1 & P2 both have: 1W, 0D, 1L (1 pt), pointDiff +10, PF 180 -> Head-to-Head favors Pair 1!
    const completedRounds: CompletedRound[] = [
      {
        roundNumber: 1,
        stageName: 'Jornada 1',
        matches: [
          {
            matchId: 'm1',
            roundNumber: 1,
            tableNumber: 1,
            pairA: pairs[0]!.playerIds,
            pairB: pairs[1]!.playerIds,
            pairAId: pairs[0]!.id,
            pairBId: pairs[1]!.id,
            status: 'completed',
            pairAScore: 100,
            pairBScore: 80,
            winnerPair: 'A',
            outcome: 'pair_a_win',
            endedBy: 'target_score'
          }
        ],
        byes: pairs[2]!.playerIds,
        byePairIds: [pairs[2]!.id],
        metrics: emptyMetrics(),
        explanations: []
      },
      {
        roundNumber: 2,
        stageName: 'Jornada 2',
        matches: [
          {
            matchId: 'm2',
            roundNumber: 2,
            tableNumber: 1,
            pairA: pairs[1]!.playerIds,
            pairB: pairs[2]!.playerIds,
            pairAId: pairs[1]!.id,
            pairBId: pairs[2]!.id,
            status: 'completed',
            pairAScore: 100,
            pairBScore: 70,
            winnerPair: 'A',
            outcome: 'pair_a_win',
            endedBy: 'target_score'
          }
        ],
        byes: pairs[0]!.playerIds,
        byePairIds: [pairs[0]!.id],
        metrics: emptyMetrics(),
        explanations: []
      },
      {
        roundNumber: 3,
        stageName: 'Jornada 3',
        matches: [
          {
            matchId: 'm3',
            roundNumber: 3,
            tableNumber: 1,
            pairA: pairs[2]!.playerIds,
            pairB: pairs[0]!.playerIds,
            pairAId: pairs[2]!.id,
            pairBId: pairs[0]!.id,
            status: 'completed',
            pairAScore: 90,
            pairBScore: 80,
            winnerPair: 'A',
            outcome: 'pair_a_win',
            endedBy: 'time_expired'
          }
        ],
        byes: pairs[1]!.playerIds,
        byePairIds: [pairs[1]!.id],
        metrics: emptyMetrics(),
        explanations: []
      }
    ];

    const standings = calculateFixedPairStandings({
      pairs,
      participants,
      completedRounds
    });

    expect(standings[0]?.pairId).toBe('pair-1');
    expect(standings[0]?.rank).toBe(1);
    expect(standings[0]?.isTied).toBe(false);
    expect(standings[1]?.pairId).toBe('pair-2');
    expect(standings[1]?.rank).toBe(2);
    expect(standings[2]?.pairId).toBe('pair-3');
    expect(standings[2]?.rank).toBe(3);

    const champ = resolveFixedPairChampion(standings, 'playoff_match', 'es');
    expect(champ?.isSharedTitle).toBe(false);
    expect(champ?.champions[0]?.pairId).toBe('pair-1');
  });

  it('declares explicit shared 1st place (never silent registration-order break) when all metrics are tied', () => {
    const { participants, pairs } = makeParticipantsAndPairs(2);
    const drawRounds: CompletedRound[] = [
      {
        roundNumber: 1,
        stageName: 'Jornada 1',
        matches: [
          {
            matchId: 'm-draw',
            roundNumber: 1,
            tableNumber: 1,
            pairA: pairs[0]!.playerIds,
            pairB: pairs[1]!.playerIds,
            pairAId: pairs[0]!.id,
            pairBId: pairs[1]!.id,
            status: 'completed',
            pairAScore: 75,
            pairBScore: 75,
            winnerPair: null,
            outcome: 'draw',
            endedBy: 'time_expired'
          }
        ],
        byes: [],
        byePairIds: [],
        metrics: emptyMetrics(),
        explanations: []
      }
    ];

    const standings = calculateFixedPairStandings({
      pairs,
      participants,
      completedRounds: drawRounds
    });

    expect(standings[0]?.matchPoints).toBe(0.5);
    expect(standings[0]?.draws).toBe(1);
    expect(standings[0]?.rank).toBe(1);
    expect(standings[0]?.isTied).toBe(true);
    expect(standings[1]?.rank).toBe(1);
    expect(standings[1]?.isTied).toBe(true);

    const champEs = resolveFixedPairChampion(standings, 'shared_title', 'es');
    const champEn = resolveFixedPairChampion(standings, 'playoff_match', 'en');
    expect(champEs?.isSharedTitle).toBe(true);
    expect(champEs?.champions).toHaveLength(2);
    expect(champEn?.isSharedTitle).toBe(true);
    expect(champEn?.resolutionNote).toMatch(/playoff match/i);
  });

  it('generates structured Fixed Pairs rules in Spanish and English', () => {
    const { pairs } = makeParticipantsAndPairs(4);
    const schedule = generateFixedPairsRoundRobinSchedule({
      pairs,
      maxPhysicalTables: null,
      seed: 'rules-seed',
      roundDurationSeconds: 1500,
      transitionMinutesBetweenRounds: 5
    });

    const rulesEs = generateFixedPairsRules({
      pairCount: 4,
      pairFormationMode: 'random_draw',
      schedule,
      config: DEFAULT_TOURNAMENT_CONFIG,
      locale: 'es'
    });
    const rulesEn = generateFixedPairsRules({
      pairCount: 4,
      pairFormationMode: 'manual',
      schedule,
      config: DEFAULT_TOURNAMENT_CONFIG,
      locale: 'en'
    });

    expect(rulesEs.modality).toBe('fixed_pairs');
    expect(rulesEs.sections.some((s) => /desempate|tie/i.test(s.title))).toBe(true);
    expect(rulesEn.modality).toBe('fixed_pairs');
    expect(rulesEn.modalityTitle).toMatch(/Fixed Pairs/i);
  });
});
