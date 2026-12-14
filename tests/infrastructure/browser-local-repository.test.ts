// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  BrowserLocalRepository,
  countRecoverableBrowserTournaments,
  StorageConflictError,
  StoragePersistenceError
} from '../../src/infrastructure/browser-local-repository.js';
import type {
  PersistedMirrorSnapshot,
  TournamentMirrorStore
} from '../../src/infrastructure/indexeddb-mirror.js';
import { TournamentService } from '../../src/application/tournament-service.js';
import { DEFAULT_TOURNAMENT_CONFIG } from '../../src/core/index.js';
import type { TournamentRecord } from '../../src/application/ports/tournament-repository.js';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  public throwOnSet = false;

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
    if (this.throwOnSet) {
      throw new Error('QuotaExceededError');
    }
    this.map.set(key, value);
  }
}

class MemoryMirrorStore implements TournamentMirrorStore {
  public snapshot: PersistedMirrorSnapshot | null = null;
  public writes = 0;
  public throwOnWrite = false;
  public throwOnRead = false;

  public async readSnapshot(): Promise<PersistedMirrorSnapshot | null> {
    if (this.throwOnRead) {
      throw new Error('IndexedDB read failure');
    }
    return this.snapshot ? structuredClone(this.snapshot) : null;
  }

  public async writeSnapshot(snapshot: PersistedMirrorSnapshot): Promise<void> {
    if (this.throwOnWrite) {
      throw new Error('IndexedDB write failure');
    }
    this.writes += 1;
    this.snapshot = structuredClone(snapshot);
  }
}

function makeRecord(overrides: Partial<TournamentRecord> = {}): TournamentRecord {
  return {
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
    createdAt: '2026-11-28T12:00:00.000Z',
    startedAt: null,
    completedAt: null,
    updatedAt: '2026-11-28T12:00:00.000Z',
    ...overrides
  };
}

describe('BrowserLocalRepository (TDD — Persistence, Tombstones & Multi-Tab Sync)', () => {
  it('persists, reloads, lists and deletes tournament records across repository instances', async () => {
    const storage = new MemoryStorage();
    const repo1 = new BrowserLocalRepository(storage, null);

    const record = makeRecord();
    await repo1.save(record);

    const repo2 = new BrowserLocalRepository(storage, null);
    const loaded = await repo2.getById('trn-1');
    expect(loaded).toEqual(record);

    const list = await repo2.list();
    expect(list).toHaveLength(1);
    expect(list[0]!.name).toBe('Copa Persistente');

    await repo2.delete('trn-1');
    expect(await repo2.getById('trn-1')).toBeNull();
  });

  it('normalizes Phase 2 legacy records missing resultAuditLogs or finalChampion without tombstones key', async () => {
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

    const repo = new BrowserLocalRepository(storage, null);
    const loaded = await repo.getById('trn-legacy');
    expect(loaded).not.toBeNull();
    expect(loaded!.resultAuditLogs).toEqual([]);
    expect(loaded!.finalChampion).toBeNull();
  });

  it('recovers from corrupted localStorage JSON using IndexedDB mirror and heals localStorage', async () => {
    const storage = new MemoryStorage();
    const mirror = new MemoryMirrorStore();
    mirror.snapshot = {
      records: { 'trn-safe': makeRecord({ id: 'trn-safe', name: 'Copa Segura' }) },
      tombstones: {}
    };
    storage.setItem('domino-tournament-manager::tournaments::v1', '{corrupted json');

    const repo = new BrowserLocalRepository(storage, mirror);
    const list = await repo.list();
    expect(list).toHaveLength(1);
    expect(list[0]?.name).toBe('Copa Segura');
    expect(storage.getItem('domino-tournament-manager::tournaments::v1')).toContain('Copa Segura');
  });

  it('throws StoragePersistenceError on delete() when both stores fail without clearing in-memory cache', async () => {
    const storage = new MemoryStorage();
    const mirror = new MemoryMirrorStore();
    const repo = new BrowserLocalRepository(storage, mirror);

    await repo.save(makeRecord({ id: 'trn-locked', name: 'Copa Protegida' }));

    storage.throwOnSet = true;
    mirror.throwOnWrite = true;

    await expect(repo.delete('trn-locked')).rejects.toThrow(StoragePersistenceError);

    // Record must still exist because delete failed durably
    expect((await repo.getById('trn-locked'))?.name).toBe('Copa Protegida');
  });

  it('prevents tombstone resurrection on partial failure (localStorage succeeds, mirror fails OR QuotaExceeded)', async () => {
    // Case A: localStorage succeeds on delete, mirror write fails -> reload does not resurrect from stale mirror
    const storageA = new MemoryStorage();
    const mirrorA = new MemoryMirrorStore();
    const repoA = new BrowserLocalRepository(storageA, mirrorA, {
      nowIso: () => '2026-11-29T12:00:00.000Z'
    });
    await repoA.save(makeRecord({ id: 'trn-del-a', updatedAt: '2026-11-29T11:00:00.000Z' }));

    mirrorA.throwOnWrite = true;
    await expect(repoA.delete('trn-del-a')).resolves.toBeUndefined();
    // Stale mirror still contains trn-del-a!
    expect(mirrorA.snapshot?.records['trn-del-a']).toBeDefined();

    // Mirror becomes writable again; new repo loads cleanly without resurrecting trn-del-a and heals mirror
    mirrorA.throwOnWrite = false;
    const reloadedA = new BrowserLocalRepository(storageA, mirrorA);
    expect(await reloadedA.getById('trn-del-a')).toBeNull();
    expect(mirrorA.snapshot?.records['trn-del-a']).toBeUndefined();
    expect(mirrorA.snapshot?.tombstones['trn-del-a']).toBeDefined();

    // Case B: localStorage QuotaExceeded on delete, mirror write succeeds -> reload heals stale localStorage
    const storageB = new MemoryStorage();
    const mirrorB = new MemoryMirrorStore();
    const repoB = new BrowserLocalRepository(storageB, mirrorB, {
      nowIso: () => '2026-11-29T12:00:00.000Z'
    });
    await repoB.save(makeRecord({ id: 'trn-del-b', updatedAt: '2026-11-29T11:00:00.000Z' }));

    storageB.throwOnSet = true;
    await expect(repoB.delete('trn-del-b')).resolves.toBeUndefined();
    // Stale localStorage still contains trn-del-b!
    expect(storageB.getItem('domino-tournament-manager::tournaments::v1')).toContain('trn-del-b');

    // Reload when storage recovers: tombstone from mirror prevents resurrection and heals localStorage
    storageB.throwOnSet = false;
    const reloadedB = new BrowserLocalRepository(storageB, mirrorB);
    expect(await reloadedB.getById('trn-del-b')).toBeNull();
    expect(storageB.getItem('domino-tournament-manager::tournaments::v1')).not.toContain('trn-del-b');
  });

  it('allows only one writer per revision across repository instances without Web Locks', async () => {
    const storage = new MemoryStorage();
    const mirror = new MemoryMirrorStore();
    const first = new BrowserLocalRepository(storage, mirror);
    const second = new BrowserLocalRepository(storage, mirror);
    try {
      const base = makeRecord();
      await first.save(base);
      const writes = await Promise.allSettled([first, second].map((repository, index) =>
        repository.save({
          ...base, name: `Writer ${index}`, updatedAt: '2026-11-28T12:00:01.000Z'
        }, { expectedUpdatedAt: base.updatedAt })
      ));
      expect(writes.filter(write => write.status === 'fulfilled')).toHaveLength(1);
      expect(writes.find(write => write.status === 'rejected')?.reason).toBeInstanceOf(StorageConflictError);
    } finally {
      first.dispose();
      second.dispose();
    }
  });

  it('prevents cross-tab overwrites, preserves tombstones across tabs, detects stale-record conflicts, and notifies subscribers', async () => {
    const sharedStorage = new MemoryStorage();
    const sharedMirror = new MemoryMirrorStore();
    let clockMs = 1_700_000_000_000;
    const nowIso = () => new Date((clockMs += 1000)).toISOString();

    const tabA = new BrowserLocalRepository(sharedStorage, sharedMirror, { nowIso });
    const tabB = new BrowserLocalRepository(sharedStorage, sharedMirror, { nowIso });

    // Both tabs start empty and hydrate their in-memory caches
    expect(await tabA.list()).toEqual([]);
    expect(await tabB.list()).toEqual([]);

    // Tab A saves trn-A, then Tab B (with previously hydrated empty cache) saves trn-B -> must NOT overwrite trn-A
    const recA = makeRecord({ id: 'trn-A', name: 'Copa Tab A', updatedAt: '2026-11-29T12:01:00.000Z' });
    const recB = makeRecord({ id: 'trn-B', name: 'Copa Tab B', updatedAt: '2026-11-29T12:02:00.000Z' });
    await tabA.save(recA);
    await tabB.save(recB);

    const listInA = await tabA.list();
    const listInB = await tabB.list();
    expect(listInA.map((r) => r.id).sort()).toEqual(['trn-A', 'trn-B']);
    expect(listInB.map((r) => r.id).sort()).toEqual(['trn-A', 'trn-B']);

    // Tab B deletes trn-A, then Tab A saves trn-C -> trn-A stays deleted
    await tabB.delete('trn-A');
    await tabA.save(makeRecord({ id: 'trn-C', name: 'Copa Tab C', updatedAt: '2026-11-29T12:04:00.000Z' }));
    expect((await tabA.list()).map((r) => r.id).sort()).toEqual(['trn-B', 'trn-C']);

    // Same-record stale overwrite detection: Tab B advances trn-B to 12:05, Tab A attempts stale save 12:03 -> StorageConflictError
    await tabB.save(makeRecord({ id: 'trn-B', name: 'Copa Tab B v2', updatedAt: '2026-11-29T12:05:00.000Z' }));
    await expect(
      tabA.save(makeRecord({ id: 'trn-B', name: 'Copa Tab B STALE', updatedAt: '2026-11-29T12:03:00.000Z' }))
    ).rejects.toThrow(StorageConflictError);
    expect((await tabA.getById('trn-B'))?.name).toBe('Copa Tab B v2');

    // Same-timestamp sequential updates remain allowed
    await expect(
      tabA.save(makeRecord({ id: 'trn-B', name: 'Copa Tab B same-ts', updatedAt: '2026-11-29T12:05:00.000Z' }))
    ).resolves.toBeUndefined();

    // External storage event notifies listener
    const listener = vi.fn();
    const unsubscribe = tabA.subscribeExternalChanges(listener);
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'domino-tournament-manager::tournaments::v1' })
    );
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    tabA.dispose();
    tabB.dispose();
  });

  it('stays 100% compatible with JSON Backup/Restore even after deleting a tournament (clears tombstone)', async () => {
    const storage = new MemoryStorage();
    const mirror = new MemoryMirrorStore();
    let seq = 1;
    let tick = 0;

    const repo = new BrowserLocalRepository(storage, mirror);
    const service = new TournamentService({
      repository: repo,
      generateId: (prefix) => `${prefix}-${seq++}`,
      nowIso: () => `2026-11-29T13:0${tick++}:00.000Z`
    });

    const created = await service.createDraft('Copa Respaldo');
    await service.addParticipantsBulk(created.id, 'P1\nP2\nP3\nP4');
    const backupJson = JSON.stringify(await service.exportBackupPayload());

    await service.deleteTournament(created.id);
    expect(await service.listTournaments()).toHaveLength(0);

    // Restoring from JSON backup clears tombstone and persists across reloads
    const summary = await service.importBackupPayload(backupJson);
    expect(summary.importedCount).toBe(1);
    expect(summary.totalAfter).toBe(1);

    const reloadedRepo = new BrowserLocalRepository(storage, mirror);
    const restored = await reloadedRepo.getById(created.id);
    expect(restored?.name).toBe('Copa Respaldo');
  });

  it('counts recoverable tournaments across localStorage and IndexedDB mirror while respecting tombstones', async () => {
    const storage = new MemoryStorage();
    const mirror = new MemoryMirrorStore();

    // Case 1: Empty stores -> 0
    expect(await countRecoverableBrowserTournaments(storage, mirror)).toBe(0);

    // Case 2: localStorage evicted/empty, IndexedDB has 2 active tournaments and 1 tombstoned -> returns 1
    mirror.snapshot = {
      records: {
        'trn-idb-1': makeRecord({ id: 'trn-idb-1', updatedAt: '2026-11-30T10:00:00.000Z' }),
        'trn-idb-del': makeRecord({ id: 'trn-idb-del', updatedAt: '2026-11-30T09:00:00.000Z' })
      },
      tombstones: {
        'trn-idb-del': '2026-11-30T10:30:00.000Z'
      }
    };
    expect(await countRecoverableBrowserTournaments(storage, mirror)).toBe(1);

    // Case 3: localStorage has the same tournament + another new one without double counting -> returns 2
    storage.setItem(
      'domino-tournament-manager::tournaments::v1',
      JSON.stringify({
        'trn-idb-1': makeRecord({ id: 'trn-idb-1', updatedAt: '2026-11-30T10:00:00.000Z' }),
        'trn-local-2': makeRecord({ id: 'trn-local-2', updatedAt: '2026-11-30T11:00:00.000Z' })
      })
    );
    expect(await countRecoverableBrowserTournaments(storage, mirror)).toBe(2);

    // Case 4: Tombstone added in localStorage hides mirror record too -> returns 1
    storage.setItem(
      'domino-tournament-manager::tombstones::v1',
      JSON.stringify({ 'trn-idb-1': '2026-11-30T11:30:00.000Z' })
    );
    expect(await countRecoverableBrowserTournaments(storage, mirror)).toBe(1);
  });
});
