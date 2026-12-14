import { describe, expect, it } from 'vitest';
import {
  buildRoundAssignmentsSummary,
  createSampleParticipants,
  filterRoundAssignments,
  formatPlayerSeatCode,
  generateFixedPairsSwissCycle,
  generateIndividualSwissCycle,
  type CompletedRound,
  type FixedPair
} from '../../src/core/index.js';
import type { TournamentRecord } from '../../src/application/ports/tournament-repository.js';

function makeIndividualSwissRecord(
  playerCount: number,
  maxPhysicalTables: number | null = null,
  names?: string[]
): TournamentRecord {
  const baseParticipants = createSampleParticipants(playerCount);
  const participants = names
    ? baseParticipants.map((p, idx) => ({ ...p, displayName: names[idx] ?? p.displayName }))
    : baseParticipants;

  const j1 = generateIndividualSwissCycle({
    participants,
    completedRounds: [],
    cycleNumber: 1,
    totalLogicalRounds: 3,
    maxPhysicalTables,
    seed: `assign-ind-${playerCount}`
  });

  const rounds = j1.rounds.map((r, rIdx) => ({
    id: `r-${r.roundNumber}`,
    roundNumber: r.roundNumber,
    phase: r.phase ?? ('regular' as const),
    stageName: r.stageName ?? `Jornada 1`,
    ...(r.cycleNumber !== undefined ? { cycleNumber: r.cycleNumber } : {}),
    ...(r.turnNumber !== undefined ? { turnNumber: r.turnNumber } : {}),
    status: rIdx === 0 ? ('in_progress' as const) : ('pending' as const),
    durationSeconds: 1500,
    elapsedBeforeRunMs: 0,
    timerStartedAtUtcMs: null,
    warningFiredAtUtcMs: null,
    expiredFiredAtUtcMs: null,
    matches: r.matches.map((m, idx) => ({
      id: `m-${r.roundNumber}-${idx + 1}`,
      tableNumber: m.tableNumber,
      pairA: m.pairA,
      pairB: m.pairB,
      status: 'pending' as const,
      pairAScore: null,
      pairBScore: null,
      winnerPair: null,
      outcome: null,
      endedBy: null,
      recordedAt: null
    })),
    byes: r.byes,
    eliminatedParticipantIds: [],
    metrics: r.metrics,
    explanations: r.explanations,
    startedAt: null,
    completedAt: null
  }));

  return {
    id: `trn-${playerCount}`,
    name: `Torneo ${playerCount}J`,
    modality: 'individual_rotating_pairs',
    status: 'in_progress',
    seed: `assign-ind-${playerCount}`,
    config: {
      format: 'individual_swiss',
      targetScore: 100,
      roundDurationSeconds: 1500,
      warningBeforeEndSeconds: 120,
      maxPhysicalTables,
      tieResolutionRule: 'allow_draw_on_time',
      finalTieBreaker: 'shared_title',
      schedulingMode: 'hybrid_competitive',
      roundPlanningMode: 'recommended_duration',
      allowCompetitivePairing: true,
      transitionMinutesBetweenRounds: 5
    },
    overrideRounds: 3,
    plannedRounds: 3,
    currentRoundNumber: 1,
    participants,
    plannedByesByRound: {},
    eliminationStages: null,
    ruleSnapshot: null,
    scheduledRounds: j1.rounds,
    rounds: [rounds[0]!],
    resultAuditLogs: [],
    finalChampion: null,
    createdAt: '2026-12-14T10:00:00.000Z',
    startedAt: '2026-12-14T10:00:00.000Z',
    completedAt: null,
    updatedAt: '2026-12-14T10:00:00.000Z'
  };
}

describe('Table Assignments & Pre-Jornada Stats (PR-D TDD)', () => {
  it('formats temporary A/B seat codes without mutating player IDs or numbers', () => {
    expect(formatPlayerSeatCode(12, 'A')).toBe('12A');
    expect(formatPlayerSeatCode(24, 'B')).toBe('24B');
  });

  it('aggregates turn vs full jornada cleanly for 30p with 4 tables without duplicating byes', () => {
    const trn30 = makeIndividualSwissRecord(30, 4);

    const turnSummary = buildRoundAssignmentsSummary(trn30, { scope: 'turn', locale: 'es' });
    expect(turnSummary.cycleNumber).toBe(1);
    expect(turnSummary.totalCycles).toBe(3);
    expect(turnSummary.turnNumber).toBe(1);
    expect(turnSummary.turnsInCycle).toBe(2);
    expect(turnSummary.tables).toHaveLength(4);
    expect(turnSummary.byes).toHaveLength(2);

    const jornadaSummary = buildRoundAssignmentsSummary(trn30, { scope: 'jornada', locale: 'es' });
    expect(jornadaSummary.tables).toHaveLength(7);
    expect(jornadaSummary.byes).toHaveLength(2);
    expect(jornadaSummary.tables.map((t) => t.tableNumber)).toEqual([1, 2, 3, 4, 1, 2, 3]);
    expect(jornadaSummary.tables.map((t) => t.turnNumber)).toEqual([1, 1, 1, 1, 2, 2, 2]);
  });

  it('uses ONLY confirmed pre-jornada results (never leaking partial or same-jornada turn results)', () => {
    const trn30 = makeIndividualSwissRecord(30, 4);
    const j1Scheduled = trn30.scheduledRounds!;

    // Complete all of Jornada 1 (Turn 1 + Turn 2)
    const j1CompletedPersisted = j1Scheduled.map((r) => ({
      id: `r-${r.roundNumber}`,
      roundNumber: r.roundNumber,
      phase: r.phase ?? ('regular' as const),
      stageName: r.stageName ?? `Jornada 1`,
      ...(r.cycleNumber !== undefined ? { cycleNumber: r.cycleNumber } : {}),
      ...(r.turnNumber !== undefined ? { turnNumber: r.turnNumber } : {}),
      status: 'completed' as const,
      durationSeconds: 1500,
      elapsedBeforeRunMs: 0,
      timerStartedAtUtcMs: null,
      warningFiredAtUtcMs: null,
      expiredFiredAtUtcMs: null,
      matches: r.matches.map((m, idx) => ({
        id: `m-${r.roundNumber}-${idx + 1}`,
        tableNumber: m.tableNumber,
        pairA: m.pairA,
        pairB: m.pairB,
        status: 'completed' as const,
        pairAScore: 100,
        pairBScore: 70,
        winnerPair: 'A' as const,
        outcome: 'pair_a_win' as const,
        endedBy: 'target_score' as const,
        recordedAt: '2026-12-14T10:30:00.000Z'
      })),
      byes: r.byes,
      eliminatedParticipantIds: [],
      metrics: r.metrics,
      explanations: r.explanations,
      startedAt: '2026-12-14T10:00:00.000Z',
      completedAt: '2026-12-14T10:30:00.000Z'
    }));

    const j1CompletedDomain: CompletedRound[] = j1CompletedPersisted.map((r) => ({
      roundNumber: r.roundNumber,
      phase: r.phase,
      stageName: r.stageName,
      byes: r.byes,
      metrics: r.metrics,
      explanations: r.explanations,
      matches: r.matches.map((m) => ({
        matchId: m.id,
        roundNumber: r.roundNumber,
        tableNumber: m.tableNumber,
        pairA: m.pairA,
        pairB: m.pairB,
        status: 'completed',
        pairAScore: m.pairAScore!,
        pairBScore: m.pairBScore!,
        winnerPair: m.winnerPair!,
        outcome: m.outcome!,
        endedBy: m.endedBy!
      }))
    }));

    const j2 = generateIndividualSwissCycle({
      participants: trn30.participants,
      completedRounds: j1CompletedDomain,
      cycleNumber: 2,
      totalLogicalRounds: 3,
      maxPhysicalTables: 4,
      seed: trn30.seed,
      startingSequentialRoundNumber: 3
    });

    // Simulate Jornada 2 Turn 1 finished with extreme margin +200/-200, currently sitting on Turn 2!
    const j2Turn1Completed = {
      id: 'r-3',
      roundNumber: j2.rounds[0]!.roundNumber,
      phase: j2.rounds[0]!.phase ?? ('regular' as const),
      stageName: j2.rounds[0]!.stageName ?? 'Jornada 2 · Turno 1',
      cycleNumber: 2,
      turnNumber: 1,
      status: 'completed' as const,
      durationSeconds: 1500,
      elapsedBeforeRunMs: 0,
      timerStartedAtUtcMs: null,
      warningFiredAtUtcMs: null,
      expiredFiredAtUtcMs: null,
      matches: j2.rounds[0]!.matches.map((m, idx) => ({
        id: `m-3-${idx + 1}`,
        tableNumber: m.tableNumber,
        pairA: m.pairA,
        pairB: m.pairB,
        status: 'completed' as const,
        pairAScore: 250,
        pairBScore: 10,
        winnerPair: 'A' as const,
        outcome: 'pair_a_win' as const,
        endedBy: 'target_score' as const,
        recordedAt: '2026-12-14T11:00:00.000Z'
      })),
      byes: j2.rounds[0]!.byes,
      eliminatedParticipantIds: [],
      metrics: j2.rounds[0]!.metrics,
      explanations: j2.rounds[0]!.explanations,
      startedAt: '2026-12-14T10:35:00.000Z',
      completedAt: '2026-12-14T11:00:00.000Z'
    };

    const j2Turn2Pending = {
      id: 'r-4',
      roundNumber: j2.rounds[1]!.roundNumber,
      phase: j2.rounds[1]!.phase ?? ('regular' as const),
      stageName: j2.rounds[1]!.stageName ?? 'Jornada 2 · Turno 2',
      cycleNumber: 2,
      turnNumber: 2,
      status: 'in_progress' as const,
      durationSeconds: 1500,
      elapsedBeforeRunMs: 0,
      timerStartedAtUtcMs: null,
      warningFiredAtUtcMs: null,
      expiredFiredAtUtcMs: null,
      matches: j2.rounds[1]!.matches.map((m, idx) => ({
        id: `m-4-${idx + 1}`,
        tableNumber: m.tableNumber,
        pairA: m.pairA,
        pairB: m.pairB,
        status: 'pending' as const,
        pairAScore: null,
        pairBScore: null,
        winnerPair: null,
        outcome: null,
        endedBy: null,
        recordedAt: null
      })),
      byes: [],
      eliminatedParticipantIds: [],
      metrics: j2.rounds[1]!.metrics,
      explanations: j2.rounds[1]!.explanations,
      startedAt: null,
      completedAt: null
    };

    const trnAtJ2T2: TournamentRecord = {
      ...trn30,
      currentRoundNumber: 4,
      scheduledRounds: [...j1Scheduled, ...j2.rounds],
      rounds: [...j1CompletedPersisted, j2Turn1Completed, j2Turn2Pending]
    };

    const summaryJ2 = buildRoundAssignmentsSummary(trnAtJ2T2, {
      roundNumber: 4,
      scope: 'jornada',
      locale: 'es'
    });

    const allSeats = summaryJ2.tables.flatMap((t) => [...t.teamA, ...t.teamB]);
    // Every player in Jornada 2 has AT MOST 1 game played prior to Jornada 2 (never 2, and diff is +/-30 or 0, NEVER +/-240!)
    for (const seat of allSeats) {
      expect(seat.wins + seat.draws + seat.losses).toBeLessThanOrEqual(1);
      expect(Math.abs(seat.pointDiff)).toBeLessThanOrEqual(30);
    }
  });

  it('builds Fixed Pairs assignments with permanent pair numbers and filters by name, number, code, and table', () => {
    const customNames = [
      'José Pérez',
      'Ana García',
      'Carlos Ruiz',
      'María López',
      'Pedro Díaz',
      'Sofía Méndez',
      'Luis Gómez',
      'Lucía Vega'
    ];
    const trn8 = makeIndividualSwissRecord(8, null, customNames);
    const summary8 = buildRoundAssignmentsSummary(trn8, { scope: 'jornada', locale: 'es' });

    const byName = filterRoundAssignments(summary8, 'jose perez');
    expect(byName.tables).toHaveLength(1);
    expect(byName.tables[0]!.teamA.concat(byName.tables[0]!.teamB).some((s) => s.number === 1)).toBe(
      true
    );

    const firstSeat = summary8.tables[0]!.teamA[0]!;
    const bySeatCode = filterRoundAssignments(summary8, firstSeat.seatCode.toLowerCase());
    expect(bySeatCode.tables.some((t) => t.tableNumber === summary8.tables[0]!.tableNumber)).toBe(true);

    const byTable = filterRoundAssignments(summary8, 'mesa 2');
    expect(byTable.tables).toHaveLength(1);
    expect(byTable.tables[0]!.tableNumber).toBe(2);

    // Fixed pairs 5 teams (2 tables + 1 bye)
    const participants10 = createSampleParticipants(10);
    const fixedPairs: FixedPair[] = Array.from({ length: 5 }, (_, idx) => ({
      id: `pair-${idx + 1}`,
      number: idx + 1,
      playerIds: [participants10[idx * 2]!.id, participants10[idx * 2 + 1]!.id],
      displayName: `${participants10[idx * 2]!.displayName} / ${participants10[idx * 2 + 1]!.displayName}`,
      status: 'active'
    }));

    const fpCycle1 = generateFixedPairsSwissCycle({
      pairs: fixedPairs,
      participants: participants10,
      completedRounds: [],
      cycleNumber: 1,
      totalLogicalRounds: 3,
      maxPhysicalTables: null,
      seed: 'assign-fp-5'
    });

    const fpRecord: TournamentRecord = {
      ...trn8,
      modality: 'fixed_pairs',
      fixedPairsFormat: 'swiss',
      fixedPairs,
      participants: participants10,
      scheduledRounds: fpCycle1.rounds,
      rounds: [
        {
          id: 'fp-r1',
          roundNumber: 1,
          phase: 'regular',
          stageName: fpCycle1.rounds[0]!.stageName ?? 'Jornada 1',
          cycleNumber: 1,
          turnNumber: 1,
          status: 'in_progress',
          durationSeconds: 1500,
          elapsedBeforeRunMs: 0,
          timerStartedAtUtcMs: null,
          warningFiredAtUtcMs: null,
          expiredFiredAtUtcMs: null,
          matches: fpCycle1.rounds[0]!.matches.map((m, idx) => ({
            id: `fp-m-${idx + 1}`,
            tableNumber: m.tableNumber,
            pairA: m.pairA,
            pairB: m.pairB,
            ...(m.pairAId !== undefined ? { pairAId: m.pairAId } : {}),
            ...(m.pairBId !== undefined ? { pairBId: m.pairBId } : {}),
            status: 'pending',
            pairAScore: null,
            pairBScore: null,
            winnerPair: null,
            outcome: null,
            endedBy: null,
            recordedAt: null
          })),
          byes: fpCycle1.rounds[0]!.byes,
          ...(fpCycle1.rounds[0]!.byePairIds !== undefined
            ? { byePairIds: fpCycle1.rounds[0]!.byePairIds }
            : {}),
          eliminatedParticipantIds: [],
          metrics: fpCycle1.rounds[0]!.metrics,
          explanations: fpCycle1.rounds[0]!.explanations,
          startedAt: null,
          completedAt: null
        }
      ]
    };

    const fpSummary = buildRoundAssignmentsSummary(fpRecord, { scope: 'jornada', locale: 'es' });
    expect(fpSummary.modality).toBe('fixed_pairs');
    expect(fpSummary.tables).toHaveLength(2);
    expect(fpSummary.byes).toHaveLength(1);
    expect(fpSummary.tables[0]!.teamA).toHaveLength(1);
    expect(fpSummary.tables[0]!.teamA[0]!.seatCode).toMatch(/^#\d+$/);
  });
});
