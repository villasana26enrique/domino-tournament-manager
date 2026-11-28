import { describe, expect, it } from 'vitest';
import { BrowserLocalRepository } from '../../src/infrastructure/browser-local-repository.js';
import type { TournamentMirrorStore } from '../../src/infrastructure/indexeddb-mirror.js';
import { DEFAULT_TOURNAMENT_CONFIG } from '../../src/core/index.js';
import type { TournamentRecord } from '../../src/application/ports/tournament-repository.js';

class MemoryMirrorStore implements TournamentMirrorStore {
  public snapshot: Record<string, TournamentRecord> | null = null;
  public writes = 0;

  public async readAll(): Promise<Record<string, TournamentRecord> | null> {
    return this.snapshot ? structuredClone(this.snapshot) : null;
  }

  public async writeAll(records: Record<string, TournamentRecord>): Promise<void> {
    this.writes += 1;
    this.snapshot = structuredClone(records);
  }
}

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

describe('BrowserLocalRepository (TDD — Persistence Adapter)', () => {
  it('persists, reloads, lists and deletes tournament records across repository instances', async () => {
    const storage = new MemoryStorage();
    const repo1 = new BrowserLocalRepository(storage);

    const record: TournamentRecord = {
      id: 'trn-1',
      name: 'Copa Persistente',
      status: 'draft',
      seed: 'seed-abc',
      config: { ...DEFAULT_TOURNAMENT_CONFIG },
      overrideRounds: null,
      plannedRounds: 5,
      currentRoundNumber: 0,
      participants: [],
      plannedByesByRound: {},
      eliminationStages: null,
      ruleSnapshot: null,
      rounds: [],
      resultAuditLogs: [],
      finalChampion: null,
      createdAt: '2026-11-27T12:00:00.000Z',
      startedAt: null,
      completedAt: null,
      updatedAt: '2026-11-27T12:00:00.000Z'
    };

    await repo1.save(record);

    const repo2 = new BrowserLocalRepository(storage);
    const loaded = await repo2.getById('trn-1');
    expect(loaded).toEqual(record);

    const list = await repo2.list();
    expect(list).toHaveLength(1);
    expect(list[0]!.name).toBe('Copa Persistente');

    await repo2.delete('trn-1');
    expect(await repo2.getById('trn-1')).toBeNull();
  });

  it('normalizes Phase 2 legacy records missing resultAuditLogs or finalChampion', async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'domino-tournament-manager::tournaments::v1',
      JSON.stringify({
        'trn-legacy': {
          id: 'trn-legacy',
          name: 'Torneo Fase 2',
          status: 'draft',
          seed: 'seed-old',
          config: { ...DEFAULT_TOURNAMENT_CONFIG },
          overrideRounds: null,
          plannedRounds: 5,
          currentRoundNumber: 0,
          participants: [],
          plannedByesByRound: {},
          eliminationStages: null,
          ruleSnapshot: null,
          rounds: [],
          createdAt: '2026-11-27T12:00:00.000Z',
          startedAt: null,
          completedAt: null,
          updatedAt: '2026-11-27T12:00:00.000Z'
        }
      })
    );

    const repo = new BrowserLocalRepository(storage);
    const loaded = await repo.getById('trn-legacy');
    expect(loaded).not.toBeNull();
    expect(loaded!.resultAuditLogs).toEqual([]);
    expect(loaded!.finalChampion).toBeNull();
  });

  it('mirrors to IndexedDB store, heals evicted localStorage, and survives QuotaExceededError', async () => {
    const storage1 = new MemoryStorage();
    const mirror = new MemoryMirrorStore();
    const repo1 = new BrowserLocalRepository(storage1, mirror);

    const record: TournamentRecord = {
      id: 'trn-mirror',
      name: 'Copa Espejo',
      status: 'in_progress',
      seed: 'seed-m1',
      config: { ...DEFAULT_TOURNAMENT_CONFIG },
      overrideRounds: null,
      plannedRounds: 5,
      currentRoundNumber: 1,
      participants: [],
      plannedByesByRound: {},
      eliminationStages: null,
      ruleSnapshot: null,
      rounds: [],
      resultAuditLogs: [],
      finalChampion: null,
      createdAt: '2026-11-28T12:00:00.000Z',
      startedAt: '2026-11-28T12:05:00.000Z',
      completedAt: null,
      updatedAt: '2026-11-28T12:10:00.000Z'
    };

    await repo1.save(record);
    expect(mirror.writes).toBe(1);
    expect(mirror.snapshot?.['trn-mirror']?.name).toBe('Copa Espejo');

    // Simulate Safari/mobile clearing localStorage while IndexedDB mirror survived
    const emptyStorage = new MemoryStorage();
    const healedRepo = new BrowserLocalRepository(emptyStorage, mirror);
    const recovered = await healedRepo.list();
    expect(recovered).toHaveLength(1);
    expect(recovered[0]?.name).toBe('Copa Espejo');
    // Re-populates localStorage automatically
    expect(emptyStorage.getItem('domino-tournament-manager::tournaments::v1')).toContain('Copa Espejo');

    // Simulate localStorage throwing QuotaExceededError while mirror still works
    class QuotaFullStorage extends MemoryStorage {
      public override setItem(): void {
        throw new Error('QuotaExceededError');
      }
    }
    const quotaStorage = new QuotaFullStorage();
    const quotaRepo = new BrowserLocalRepository(quotaStorage, mirror);
    const secondRecord: TournamentRecord = {
      ...record,
      id: 'trn-quota',
      name: 'Copa Cuota',
      updatedAt: '2026-11-28T12:20:00.000Z'
    };
    await expect(quotaRepo.save(secondRecord)).resolves.toBeUndefined();
    expect((await quotaRepo.getById('trn-quota'))?.name).toBe('Copa Cuota');

    // Delete propagates to mirror as well
    await quotaRepo.delete('trn-quota');
    expect(mirror.snapshot?.['trn-quota']).toBeUndefined();
  });
});
