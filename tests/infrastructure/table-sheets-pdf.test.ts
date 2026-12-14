// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  createSampleParticipants,
  generateFixedPairsSwissCycle,
  generateIndividualSwissCycle,
  type FixedPair
} from '../../src/core/index.js';
import type { TournamentRecord } from '../../src/application/ports/tournament-repository.js';
import {
  generateAssignmentsListPdf,
  generateTableSheetsPdf
} from '../../src/infrastructure/pdf-exporter.js';
import { createAnalyticsController } from '../../src/infrastructure/analytics.js';

function decodePdfHeader(bytes: Uint8Array): string {
  return new TextDecoder('ascii').decode(bytes.slice(0, 5));
}

function countRawPdfPages(bytes: Uint8Array): number {
  const latin1 = new TextDecoder('latin1').decode(bytes);
  return (latin1.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
}

function buildActiveIndividualSwissRecord(
  playerCount: number,
  maxPhysicalTables: number | null = null
): TournamentRecord {
  const participants = createSampleParticipants(playerCount);
  const j1 = generateIndividualSwissCycle({
    participants,
    completedRounds: [],
    cycleNumber: 1,
    totalLogicalRounds: 3,
    maxPhysicalTables,
    seed: `pdf-ind-${playerCount}`
  });

  return {
    id: `trn-pdf-${playerCount}`,
    name: `Torneo ${playerCount} Jugadores`,
    modality: 'individual_rotating_pairs',
    status: 'in_progress',
    seed: `pdf-ind-${playerCount}`,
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
    plannedRounds: j1.rounds.length,
    currentRoundNumber: 1,
    participants,
    plannedByesByRound: {},
    eliminationStages: null,
    ruleSnapshot: null,
    scheduledRounds: j1.rounds,
    rounds: [
      {
        id: 'r-1',
        roundNumber: j1.rounds[0]!.roundNumber,
        phase: j1.rounds[0]!.phase ?? 'regular',
        stageName: j1.rounds[0]!.stageName ?? 'Jornada 1',
        ...(j1.rounds[0]!.cycleNumber !== undefined
          ? { cycleNumber: j1.rounds[0]!.cycleNumber }
          : {}),
        ...(j1.rounds[0]!.turnNumber !== undefined
          ? { turnNumber: j1.rounds[0]!.turnNumber }
          : {}),
        status: 'in_progress',
        durationSeconds: 1500,
        elapsedBeforeRunMs: 0,
        timerStartedAtUtcMs: null,
        warningFiredAtUtcMs: null,
        expiredFiredAtUtcMs: null,
        matches: j1.rounds[0]!.matches.map((m, idx) => ({
          id: `m-1-${idx + 1}`,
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
        byes: j1.rounds[0]!.byes,
        eliminatedParticipantIds: [],
        metrics: j1.rounds[0]!.metrics,
        explanations: j1.rounds[0]!.explanations,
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
  };
}

describe('Printable Table Sheets & Master List PDFs (PR-D TDD)', () => {
  it.each([
    { players: 20, maxTables: null, expectedPages: 5, expectedByes: 0 },
    { players: 24, maxTables: null, expectedPages: 6, expectedByes: 0 },
    { players: 30, maxTables: 4, expectedPages: 7, expectedByes: 2 },
    { players: 160, maxTables: null, expectedPages: 40, expectedByes: 0 },
    { players: 200, maxTables: null, expectedPages: 50, expectedByes: 0 }
  ])(
    'generates exact $expectedPages A4 sheets (0 blank pages) for $players players within performance budget',
    ({ players, maxTables, expectedPages, expectedByes }) => {
      const record = buildActiveIndividualSwissRecord(players, maxTables);
      const t0 = performance.now();
      const result = generateTableSheetsPdf(record, {
        locale: 'es',
        scope: 'jornada'
      });
      const elapsedMs = performance.now() - t0;

      expect(decodePdfHeader(result.bytes)).toBe('%PDF-');
      expect(result.pageCount).toBe(expectedPages);
      expect(countRawPdfPages(result.bytes)).toBe(expectedPages);
      expect(result.summary.byes).toHaveLength(expectedByes);
      expect(result.bytes.byteLength).toBeGreaterThan(2000);
      expect(elapsedMs).toBeLessThan(5000);
    }
  );

  it('generates Fixed Pairs table sheets and master assignments list in ES and EN', () => {
    const participants = createSampleParticipants(10);
    const pairs: FixedPair[] = Array.from({ length: 5 }, (_, idx) => ({
      id: `pair-${idx + 1}`,
      number: idx + 1,
      playerIds: [participants[idx * 2]!.id, participants[idx * 2 + 1]!.id],
      displayName: `Pareja ${idx + 1}`,
      status: 'active'
    }));
    const cycle1 = generateFixedPairsSwissCycle({
      pairs,
      participants,
      completedRounds: [],
      cycleNumber: 1,
      totalLogicalRounds: 3,
      maxPhysicalTables: null,
      seed: 'pdf-fp-5'
    });

    const fpRecord: TournamentRecord = {
      ...buildActiveIndividualSwissRecord(10, null),
      modality: 'fixed_pairs',
      fixedPairsFormat: 'swiss',
      fixedPairs: pairs,
      participants,
      scheduledRounds: cycle1.rounds,
      rounds: [
        {
          id: 'fp-r1',
          roundNumber: 1,
          phase: 'regular',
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
          byes: cycle1.rounds[0]!.byes,
          ...(cycle1.rounds[0]!.byePairIds !== undefined
            ? { byePairIds: cycle1.rounds[0]!.byePairIds }
            : {}),
          eliminatedParticipantIds: [],
          metrics: cycle1.rounds[0]!.metrics,
          explanations: cycle1.rounds[0]!.explanations,
          startedAt: null,
          completedAt: null
        }
      ]
    };

    const sheetsEn = generateTableSheetsPdf(fpRecord, { locale: 'en', scope: 'jornada' });
    expect(decodePdfHeader(sheetsEn.bytes)).toBe('%PDF-');
    expect(sheetsEn.pageCount).toBe(2);
    expect(countRawPdfPages(sheetsEn.bytes)).toBe(2);
    expect(sheetsEn.summary.byes).toHaveLength(1);

    const listEs = generateAssignmentsListPdf(fpRecord, { locale: 'es', scope: 'jornada' });
    expect(decodePdfHeader(listEs.bytes)).toBe('%PDF-');
    expect(listEs.pageCount).toBeGreaterThanOrEqual(1);
    expect(listEs.summary.tables).toHaveLength(2);
    expect(listEs.summary.byes).toHaveLength(1);
  });

  it('tracks table_sheets and assignments_list PDF exports in analytics without PII', () => {
    window.localStorage.clear();
    delete (window as { dataLayer?: unknown[] }).dataLayer;
    const controller = createAnalyticsController({
      measurementId: 'G-TESTPRD123'
    });
    controller.setConsent('granted');
    controller.trackKeyEvent({ name: 'pdf_exported', pdfType: 'table_sheets' });
    controller.trackKeyEvent({ name: 'pdf_exported', pdfType: 'assignments_list' });

    const raw = (window as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [];
    const pdfTypes = raw
      .map((entry) => Array.from(entry))
      .filter((args) => args[0] === 'event' && args[1] === 'pdf_exported')
      .map((args) => (args[2] as Record<string, unknown>).pdf_type);

    expect(pdfTypes).toEqual(['table_sheets', 'assignments_list']);
  });
});
