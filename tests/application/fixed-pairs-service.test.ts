// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { TournamentService } from '../../src/application/tournament-service.js';
import {
  getTournamentModality,
  type TournamentRecord
} from '../../src/application/ports/tournament-repository.js';
import {
  computeTournamentStats,
  DEFAULT_TOURNAMENT_CONFIG,
  planFixedPairsTournament
} from '../../src/core/index.js';
import { BrowserLocalRepository } from '../../src/infrastructure/browser-local-repository.js';
import type {
  PersistedMirrorSnapshot,
  TournamentMirrorStore
} from '../../src/infrastructure/indexeddb-mirror.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import {
  generateFinalReportPdfBytes,
  generateRulesPdfBytes
} from '../../src/infrastructure/pdf-exporter.js';
import { buildChampionCardSvg } from '../../src/infrastructure/share-card-exporter.js';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  public get length(): number {
    return this.map.size;
  }
  public clear(): void {
    this.map.clear();
  }
  public getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  public key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  public removeItem(key: string): void {
    this.map.delete(key);
  }
  public setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

class MemoryMirrorStore implements TournamentMirrorStore {
  public snapshot: PersistedMirrorSnapshot | null = null;
  public async readSnapshot(): Promise<PersistedMirrorSnapshot | null> {
    return this.snapshot;
  }
  public async writeSnapshot(snapshot: PersistedMirrorSnapshot): Promise<void> {
    this.snapshot = snapshot;
  }
}

function createServiceWithRepo(
  repo: InMemoryTournamentRepository | BrowserLocalRepository,
  initialMs = 1_710_000_000_000
) {
  let seq = 1;
  let nowMs = initialMs;
  return new TournamentService({
    repository: repo,
    generateId: (prefix) => `${prefix}-${seq++}`,
    nowIso: () => new Date(nowMs++).toISOString(),
    nowUtcMs: () => nowMs
  });
}

describe('Fixed Pairs Service, Compatibility & Exports', () => {
  let repo: InMemoryTournamentRepository;
  let service: TournamentService;

  beforeEach(() => {
    repo = new InMemoryTournamentRepository();
    service = createServiceWithRepo(repo);
  });

  it('completes a full manual fixed-pairs Round Robin lifecycle and locks mutations once started', async () => {
    const draft = await service.createDraft('Copa Parejas Manual', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    expect(getTournamentModality(draft)).toBe('fixed_pairs');
    expect(draft.pairFormationMode).toBe('manual');

    const added1 = await service.addFixedPair(draft.id, 'José', 'Pedro');
    expect(added1.fixedPairs).toHaveLength(1);
    expect(added1.participants).toHaveLength(2);

    const addedBulk = await service.addFixedPairsBulk(
      draft.id,
      'Luis / Carlos\nMiguel / Ramón\nAna / Elena'
    );
    expect(addedBulk.fixedPairs).toHaveLength(4);
    const secondPairId = addedBulk.fixedPairs![1]!.id;

    // Edit & remove then re-add before starting
    const updated = await service.updateFixedPair(draft.id, secondPairId, 'Luis', 'Andrés');
    expect(updated.fixedPairs![1]!.displayName).toBe('Luis / Andrés');
    const removed = await service.removeFixedPair(draft.id, updated.fixedPairs![3]!.id);
    expect(removed.fixedPairs).toHaveLength(3);
    expect(removed.participants).toHaveLength(6);
    await service.addFixedPair(draft.id, 'Ana', 'María');

    // Preview confirms Round Robin recommended, Swiss available (4 pairs), and Elimination disabled
    const preview = await service.previewTournament(draft.id);
    expect(preview.modality).toBe('fixed_pairs');
    expect(preview.totalMatches).toBe(6);
    expect(preview.fixedPairsFormats?.find((f) => f.format === 'round_robin')?.available).toBe(true);
    expect(preview.fixedPairsFormats?.find((f) => f.format === 'swiss')?.available).toBe(true);
    expect(
      preview.fixedPairsFormats?.find((f) => f.format === 'single_elimination')?.available
    ).toBe(false);

    // Start locks modality, pairs, and player contingencies
    const started = await service.confirmAndStartTournament(draft.id);
    expect(started.status).toBe('in_progress');
    expect(started.plannedRounds).toBe(3);
    expect(started.rounds).toHaveLength(1);
    expect(started.fixedPairs).toHaveLength(4);

    await expect(service.addFixedPair(started.id, 'Extra1', 'Extra2')).rejects.toThrow();
    await expect(service.updateFixedPair(started.id, secondPairId, 'X', 'Y')).rejects.toThrow();
    await expect(service.removeFixedPair(started.id, secondPairId)).rejects.toThrow();
    await expect(service.generateRandomFixedPairs(started.id)).rejects.toThrow();
    await expect(
      service.substituteActivePlayer(started.id, started.participants[0]!.id, 'Suplente')
    ).rejects.toThrow();
    await expect(
      service.withdrawActivePlayer(started.id, started.participants[0]!.id)
    ).rejects.toThrow();

    // Play all 3 logical rounds (6 total matches), including a time draw in round 1
    let current = started;
    for (let rIdx = 0; rIdx < 3; rIdx += 1) {
      const activeRound = current.rounds[rIdx]!;
      for (let mIdx = 0; mIdx < activeRound.matches.length; mIdx += 1) {
        const match = activeRound.matches[mIdx]!;
        if (rIdx === 0 && mIdx === 0) {
          current = await service.recordMatchResult(current.id, {
            matchId: match.id,
            pairAScore: 65,
            pairBScore: 65,
            endedBy: 'time_expired'
          });
        } else {
          current = await service.recordMatchResult(current.id, {
            matchId: match.id,
            pairAScore: 105,
            pairBScore: 70,
            endedBy: 'target_score'
          });
        }
      }
      current = await service.completeRoundAndAdvance(current.id);
    }

    expect(current.status).toBe('completed');
    expect(current.fixedPairChampion).toBeTruthy();
    expect(current.fixedPairChampion!.champions.length).toBeGreaterThanOrEqual(1);
    expect(current.finalChampion).toBeNull();

    const standings = service.computeFixedPairStandingsForRecord(current);
    expect(standings).toHaveLength(4);
    expect(standings.reduce((sum, row) => sum + row.gamesPlayed, 0)).toBe(12);
    expect(standings.some((row) => row.draws === 1 && row.matchPoints >= 0.5)).toBe(true);
  });

  it('persists seeded random draws across reloads without re-shuffling automatically', async () => {
    const storage = new MemoryStorage();
    const mirror = new MemoryMirrorStore();
    const repo1 = new BrowserLocalRepository(storage, mirror);
    const svc1 = createServiceWithRepo(repo1);

    const draft = await svc1.createDraft('Torneo Sorteo Fijo', {
      modality: 'fixed_pairs',
      pairFormationMode: 'random_draw'
    });
    await svc1.addParticipantsBulk(draft.id, 'Ana\nBeto\nCarlos\nDiana\nElena\nFrank');

    const drawnFirst = await svc1.generateRandomFixedPairs(draft.id);
    expect(drawnFirst.fixedPairs).toHaveLength(3);

    const redrawn = await svc1.generateRandomFixedPairs(draft.id, { regenerateSeed: true });
    expect(redrawn.fixedPairs).toHaveLength(3);
    expect(redrawn.seed).not.toBe(drawnFirst.seed);
    const savedPairsSnapshot = redrawn.fixedPairs!.map((p) => p.displayName);

    // Reload from a brand new repository instance reading persisted storage at a later timestamp
    const repo2 = new BrowserLocalRepository(storage, mirror);
    const svc2 = createServiceWithRepo(repo2, 1_710_000_060_000);
    const reloaded = await svc2.getTournament(draft.id);

    expect(reloaded?.fixedPairs?.map((p) => p.displayName)).toEqual(savedPairsSnapshot);
    expect(reloaded?.seed).toBe(redrawn.seed);

    const started = await svc2.confirmAndStartTournament(draft.id);
    expect(started.status).toBe('in_progress');
    expect(started.fixedPairs?.map((p) => p.displayName)).toEqual(savedPairsSnapshot);
  });

  it('preserves full backward compatibility with legacy individual backups lacking modality and supports mixed backup restore', async () => {
    const legacyIndividualDraft = await service.createDraft('Torneo Histórico Individual');
    await service.addParticipantsBulk(
      legacyIndividualDraft.id,
      'J1\nJ2\nJ3\nJ4\nJ5\nJ6\nJ7\nJ8'
    );
    const startedInd = await service.confirmAndStartTournament(legacyIndividualDraft.id);

    // Strip modality & fixed-pair fields to simulate pre-Fixed-Pairs persisted payload
    const strippedLegacy: Record<string, unknown> = { ...startedInd };
    delete strippedLegacy.modality;
    delete strippedLegacy.pairFormationMode;
    delete strippedLegacy.fixedPairs;
    delete strippedLegacy.fixedPairsFormat;
    delete strippedLegacy.fixedPairChampion;

    const fixedDraft = await service.createDraft('Torneo Parejas Mixto', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await service.addFixedPairsBulk(fixedDraft.id, 'P1A / P1B\nP2A / P2B\nP3A / P3B\nP4A / P4B');
    const startedFixed = await service.confirmAndStartTournament(fixedDraft.id);

    const freshRepo = new InMemoryTournamentRepository();
    const freshService = createServiceWithRepo(freshRepo);

    const importSummary = await freshService.importBackupPayload(
      JSON.stringify({
        schemaVersion: '1.0.0',
        app: 'Domino Tournament Manager',
        exportedAt: '2026-12-01T12:00:00.000Z',
        tournaments: [strippedLegacy as unknown as TournamentRecord, startedFixed]
      })
    );

    expect(importSummary.importedCount).toBe(2);

    const restoredLegacy = await freshService.getTournament(startedInd.id);
    const restoredFixed = await freshService.getTournament(startedFixed.id);
    expect(restoredLegacy).not.toBeNull();
    expect(getTournamentModality(restoredLegacy!)).toBe('individual_rotating_pairs');
    expect(await freshService.getStandings(restoredLegacy!.id)).toHaveLength(8);
    expect(restoredFixed).not.toBeNull();
    expect(getTournamentModality(restoredFixed!)).toBe('fixed_pairs');
  });

  it('exports valid ES & EN Rules PDF, Final Report PDF, and Share Card SVG without Individual Champion copy', async () => {
    const draft = await service.createDraft('Copa Exportación', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await service.addFixedPairsBulk(draft.id, 'José / Pedro\nLuis / Carlos');
    let current = await service.confirmAndStartTournament(draft.id);
    const match = current.rounds[0]!.matches[0]!;
    current = await service.recordMatchResult(current.id, {
      matchId: match.id,
      pairAScore: 104,
      pairBScore: 68,
      endedBy: 'target_score'
    });
    current = await service.completeRoundAndAdvance(current.id);

    const teamStandings = service.computeFixedPairStandingsForRecord(current);
    const completedRounds = current.rounds.map((r) => ({
      roundNumber: r.roundNumber,
      phase: r.phase,
      stageName: r.stageName,
      byes: r.byes,
      ...(r.byePairIds ? { byePairIds: r.byePairIds } : {}),
      metrics: r.metrics,
      explanations: r.explanations,
      matches: r.matches
        .filter((m) => m.status === 'completed')
        .map((m) => ({
          matchId: m.id,
          roundNumber: r.roundNumber,
          tableNumber: m.tableNumber,
          pairA: m.pairA,
          pairB: m.pairB,
          ...(m.pairAId ? { pairAId: m.pairAId } : {}),
          ...(m.pairBId ? { pairBId: m.pairBId } : {}),
          status: 'completed' as const,
          pairAScore: m.pairAScore ?? 0,
          pairBScore: m.pairBScore ?? 0,
          winnerPair: m.winnerPair,
          outcome: m.outcome ?? 'draw',
          endedBy: m.endedBy ?? 'target_score'
        }))
    }));
    const stats = computeTournamentStats(current.participants, completedRounds, []);
    const plan = planFixedPairsTournament({
      pairs: current.fixedPairs!,
      pairFormationMode: 'manual',
      config: DEFAULT_TOURNAMENT_CONFIG,
      seed: current.seed,
      locale: 'es'
    });

    const rulesBytes = generateRulesPdfBytes(current.name, plan.rulesDocument, current.seed, 'es');
    expect(new TextDecoder('ascii').decode(rulesBytes.slice(0, 5))).toBe('%PDF-');
    expect(rulesBytes.byteLength).toBeGreaterThan(1000);

    for (const locale of ['es', 'en'] as const) {
      const reportBytes = generateFinalReportPdfBytes(current, [], stats, locale, {
        fixedPairStandings: teamStandings
      });
      const reportDecoded = new TextDecoder('latin1').decode(reportBytes);
      expect(reportDecoded.startsWith('%PDF-')).toBe(true);
      expect(reportDecoded).not.toContain('Campeón Individual');
      expect(reportDecoded).not.toContain('Individual Champion');

      const svg = buildChampionCardSvg({
        tournament: current,
        standings: [],
        fixedPairStandings: teamStandings,
        stats,
        locale,
        clubBranding: { clubName: 'Club Central', logoDataUrl: null }
      });
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toContain('José / Pedro');
      expect(svg).not.toContain('Campeón Individual');
      expect(svg).not.toContain('Individual Champion');
      if (locale === 'es') {
        expect(svg).toMatch(/PAREJA CAMPEONA/i);
      } else {
        expect(svg).toMatch(/CHAMPION PAIR/i);
      }
    }
  });
});
