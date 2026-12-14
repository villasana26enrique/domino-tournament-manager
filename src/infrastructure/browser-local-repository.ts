import type {
  SaveTournamentOptions,
  TournamentRecord,
  TournamentRepository
} from '../application/ports/tournament-repository.js';
import {
  createDefaultIndexedDbMirror,
  type PersistedMirrorSnapshot,
  type TournamentMirrorStore
} from './indexeddb-mirror.js';

const STORAGE_KEY = 'domino-tournament-manager::tournaments::v1';
const TOMBSTONES_KEY = 'domino-tournament-manager::tombstones::v1';
const DEFAULT_SYNC_CHANNEL = 'domino-tournament-manager::sync';
const WRITE_LOCK_NAME = 'domino-tournament-manager::storage-write';

export class StoragePersistenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoragePersistenceError';
  }
}

export class StorageConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageConflictError';
  }
}

export interface BrowserLocalRepositoryOptions {
  nowIso?: () => string;
  channelName?: string;
}

function normalizeRecord(raw: TournamentRecord): TournamentRecord {
  return {
    ...raw,
    resultAuditLogs: Array.isArray(raw.resultAuditLogs) ? raw.resultAuditLogs : [],
    finalChampion: raw.finalChampion ?? null
  };
}

function bumpIsoByOneMs(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isFinite(parsed)) {
    return new Date(parsed + 1).toISOString();
  }
  return `${iso}\uffff`;
}

function doesTargetNeedSync(
  source: PersistedMirrorSnapshot | null,
  merged: PersistedMirrorSnapshot,
  forceIfSourceCorrupt = false
): boolean {
  if (forceIfSourceCorrupt) return true;
  const mergedHasData =
    Object.keys(merged.records).length > 0 || Object.keys(merged.tombstones).length > 0;
  if (!source) return mergedHasData;

  for (const [id, record] of Object.entries(merged.records)) {
    const srcRecord = source.records[id];
    if (!srcRecord || (record.updatedAt ?? '') > (srcRecord.updatedAt ?? '')) {
      return true;
    }
  }
  for (const id of Object.keys(source.records)) {
    if (!merged.records[id]) {
      return true;
    }
  }
  for (const [id, deletedAt] of Object.entries(merged.tombstones)) {
    const srcDeletedAt = source.tombstones[id];
    if (!srcDeletedAt || deletedAt > srcDeletedAt) {
      return true;
    }
  }
  return false;
}

function mergeSnapshots(
  local: PersistedMirrorSnapshot,
  localCorrupt: boolean,
  mirror: PersistedMirrorSnapshot | null
): {
  merged: PersistedMirrorSnapshot;
  localNeedsSync: boolean;
  mirrorNeedsSync: boolean;
} {
  const tombstones: Record<string, string> = {};
  const records: Record<string, TournamentRecord> = {};

  for (const [id, deletedAt] of Object.entries(local.tombstones)) {
    tombstones[id] = deletedAt;
  }
  if (mirror) {
    for (const [id, deletedAt] of Object.entries(mirror.tombstones)) {
      const existing = tombstones[id];
      if (!existing || deletedAt > existing) {
        tombstones[id] = deletedAt;
      }
    }
  }

  for (const [id, record] of Object.entries(local.records)) {
    records[id] = normalizeRecord(structuredClone(record));
  }
  if (mirror) {
    for (const [id, mirrorRecord] of Object.entries(mirror.records)) {
      const existing = records[id];
      if (!existing || (mirrorRecord.updatedAt ?? '') > (existing.updatedAt ?? '')) {
        records[id] = normalizeRecord(structuredClone(mirrorRecord));
      }
    }
  }

  for (const [id, deletedAt] of Object.entries(tombstones)) {
    const record = records[id];
    if (record && deletedAt >= (record.updatedAt ?? '')) {
      delete records[id];
    }
  }

  const merged: PersistedMirrorSnapshot = { records, tombstones };
  return {
    merged,
    localNeedsSync: doesTargetNeedSync(local, merged, localCorrupt),
    mirrorNeedsSync: doesTargetNeedSync(mirror, merged)
  };
}

function safeStorageGetItem(storage: Storage | null | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function readLocalSnapshotFromStorage(storage: Storage | null | undefined): {
  snapshot: PersistedMirrorSnapshot;
  corrupt: boolean;
} {
  let corrupt = false;
  let records: Record<string, TournamentRecord> = {};
  let tombstones: Record<string, string> = {};

  const rawRecords = safeStorageGetItem(storage, STORAGE_KEY);
  if (rawRecords) {
    try {
      const parsed = JSON.parse(rawRecords) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        records = parsed as Record<string, TournamentRecord>;
      } else {
        corrupt = true;
      }
    } catch {
      corrupt = true;
    }
  }

  const rawTombstones = safeStorageGetItem(storage, TOMBSTONES_KEY);
  if (rawTombstones) {
    try {
      const parsed = JSON.parse(rawTombstones) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const validEntries = Object.entries(parsed).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string'
        );
        tombstones = Object.fromEntries(validEntries);
      } else {
        corrupt = true;
      }
    } catch {
      corrupt = true;
    }
  }

  return {
    snapshot: { records, tombstones },
    corrupt
  };
}

/**
 * Counts active recoverable tournaments across `localStorage` and the IndexedDB mirror
 * while applying tombstone rules, without opening sync channels or mutating storage.
 */
export async function countRecoverableBrowserTournaments(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null,
  mirror: TournamentMirrorStore | null | undefined = undefined
): Promise<number> {
  const { snapshot: local, corrupt: localCorrupt } = readLocalSnapshotFromStorage(storage);
  const resolvedMirror = mirror === undefined ? createDefaultIndexedDbMirror() : mirror;
  let mirrorSnapshot: PersistedMirrorSnapshot | null = null;
  if (resolvedMirror) {
    try {
      mirrorSnapshot = await resolvedMirror.readSnapshot();
    } catch {
      mirrorSnapshot = null;
    }
  }
  const { merged } = mergeSnapshots(local, localCorrupt, mirrorSnapshot);
  return Object.keys(merged.records).length;
}

export class BrowserLocalRepository implements TournamentRepository {
  private readonly storage: Storage;
  private readonly mirror: TournamentMirrorStore | null;
  private readonly nowIso: () => string;
  private readonly tabId: string;
  private readonly channel: BroadcastChannel | null;
  private readonly listeners = new Set<() => void>();
  private readonly storageListener: ((event: StorageEvent) => void) | null = null;

  private cache: PersistedMirrorSnapshot | null = null;
  private hydrationPromise: Promise<PersistedMirrorSnapshot> | null = null;
  // Web Locks serialize tabs. Without them, instances in this JS context
  // still need to share a queue when checking and writing the same snapshot.
  private static writeQueue: Promise<unknown> = Promise.resolve();
  private lastLocalRaw: string | null = null;
  private lastTombstonesRaw: string | null = null;

  constructor(
    storage: Storage = window.localStorage,
    mirror?: TournamentMirrorStore | null,
    options?: BrowserLocalRepositoryOptions
  ) {
    this.storage = storage;
    this.mirror = mirror === undefined ? createDefaultIndexedDbMirror() : mirror;
    this.nowIso = options?.nowIso ?? (() => new Date().toISOString());
    this.tabId =
      typeof globalThis.crypto !== 'undefined' && 'randomUUID' in globalThis.crypto
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;

    const channelName = options?.channelName ?? DEFAULT_SYNC_CHANNEL;
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(channelName);
      this.channel.addEventListener('message', (event: MessageEvent<{ senderTabId?: string }>) => {
        if (event.data?.senderTabId === this.tabId) return;
        this.handleExternalUpdate();
      });
    } else {
      this.channel = null;
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this.storageListener = (event: StorageEvent) => {
        if (event.key === STORAGE_KEY || event.key === TOMBSTONES_KEY || event.key === null) {
          this.handleExternalUpdate();
        }
      };
      window.addEventListener('storage', this.storageListener);
    }
  }

  public subscribeExternalChanges(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public dispose(): void {
    this.listeners.clear();
    if (this.storageListener && typeof window !== 'undefined') {
      window.removeEventListener('storage', this.storageListener);
    }
    this.channel?.close();
  }

  public async save(record: TournamentRecord, options?: SaveTournamentOptions): Promise<void> {
    await this.withWriteLock(async () => {
      const snapshot = await this.loadMergedSnapshot(true);
      const existing = snapshot.records[record.id];
      if (
        options?.expectedUpdatedAt !== undefined &&
        (!existing || existing.updatedAt !== options.expectedUpdatedAt)
      ) {
        throw new StorageConflictError(
          `Conflicto entre pestañas: "${record.name}" cambió mientras se procesaba la operación.`
        );
      }
      if (existing && (existing.updatedAt ?? '') > (record.updatedAt ?? '')) {
        throw new StorageConflictError(
          `Conflicto entre pestañas: "${record.name}" tiene una versión más reciente guardada.`
        );
      }

      const nextSnapshot: PersistedMirrorSnapshot = {
        records: {
          ...snapshot.records,
          [record.id]: normalizeRecord(structuredClone(record))
        },
        tombstones: { ...snapshot.tombstones }
      };
      delete nextSnapshot.tombstones[record.id];

      await this.commitSnapshot(
        nextSnapshot,
        'No se pudo guardar el torneo: el almacenamiento local del dispositivo rechazó la escritura.'
      );
    });
  }

  public async getById(id: string): Promise<TournamentRecord | null> {
    const snapshot = await this.ensureFreshSnapshot();
    const found = snapshot.records[id];
    return found ? normalizeRecord(structuredClone(found)) : null;
  }

  public async list(): Promise<TournamentRecord[]> {
    const snapshot = await this.ensureFreshSnapshot();
    return Object.values(snapshot.records)
      .map((item) => normalizeRecord(structuredClone(item)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async delete(id: string): Promise<void> {
    await this.withWriteLock(async () => {
      const snapshot = await this.loadMergedSnapshot(true);
      const existing = snapshot.records[id];
      const existingTombstone = snapshot.tombstones[id];

      let deletedAt = this.nowIso();
      if (existing && deletedAt <= (existing.updatedAt ?? '')) {
        deletedAt = bumpIsoByOneMs(existing.updatedAt);
      }
      if (existingTombstone && deletedAt <= existingTombstone) {
        deletedAt = bumpIsoByOneMs(existingTombstone);
      }

      const nextRecords = { ...snapshot.records };
      delete nextRecords[id];

      const nextSnapshot: PersistedMirrorSnapshot = {
        records: nextRecords,
        tombstones: {
          ...snapshot.tombstones,
          [id]: deletedAt
        }
      };

      await this.commitSnapshot(
        nextSnapshot,
        'No se pudo eliminar el torneo de forma persistente: el almacenamiento local falló.'
      );
    });
  }

  private handleExternalUpdate(): void {
    this.cache = null;
    for (const listener of this.listeners) {
      listener();
    }
  }

  private async ensureFreshSnapshot(): Promise<PersistedMirrorSnapshot> {
    const currentLocalRaw = this.safeGetItem(STORAGE_KEY);
    const currentTombstonesRaw = this.safeGetItem(TOMBSTONES_KEY);
    const localChanged =
      currentLocalRaw !== this.lastLocalRaw || currentTombstonesRaw !== this.lastTombstonesRaw;

    if (this.cache && !localChanged) {
      return this.cache;
    }

    if (this.hydrationPromise && !localChanged) {
      return this.hydrationPromise;
    }

    // Hydration can repair either store, so it must not write back a stale
    // mirror while a score and its audit entry are being committed.
    const promise = this.withWriteLock(() => this.loadMergedSnapshot(true)).finally(() => {
      if (this.hydrationPromise === promise) {
        this.hydrationPromise = null;
      }
    });
    this.hydrationPromise = promise;
    return promise;
  }

  private async loadMergedSnapshot(healStores: boolean): Promise<PersistedMirrorSnapshot> {
    const { snapshot: local, corrupt: localCorrupt } = this.readLocalSnapshot();
    const mirror = await this.safeMirrorRead();
    const { merged, localNeedsSync, mirrorNeedsSync } = mergeSnapshots(
      local,
      localCorrupt,
      mirror
    );

    if (healStores) {
      if (localNeedsSync) {
        this.tryWriteLocalSnapshot(merged);
      }
      if (mirrorNeedsSync && this.mirror) {
        await this.tryWriteMirrorSnapshot(merged);
      }
    }

    this.lastLocalRaw = this.safeGetItem(STORAGE_KEY);
    this.lastTombstonesRaw = this.safeGetItem(TOMBSTONES_KEY);
    this.cache = merged;
    return merged;
  }

  private async commitSnapshot(
    nextSnapshot: PersistedMirrorSnapshot,
    errorMessage: string
  ): Promise<void> {
    const localOk = this.tryWriteLocalSnapshot(nextSnapshot);
    const mirrorOk = await this.tryWriteMirrorSnapshot(nextSnapshot);

    if (!localOk && !mirrorOk) {
      throw new StoragePersistenceError(errorMessage);
    }

    this.lastLocalRaw = this.safeGetItem(STORAGE_KEY);
    this.lastTombstonesRaw = this.safeGetItem(TOMBSTONES_KEY);
    this.cache = nextSnapshot;
    this.channel?.postMessage({ senderTabId: this.tabId });
  }

  private withWriteLock<T>(operation: () => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      if (typeof navigator !== 'undefined' && navigator.locks?.request) {
        return navigator.locks.request(WRITE_LOCK_NAME, operation);
      }
      return operation();
    };

    const next = BrowserLocalRepository.writeQueue.then(run, run);
    BrowserLocalRepository.writeQueue = next.catch(() => undefined);
    return next;
  }

  private readLocalSnapshot(): { snapshot: PersistedMirrorSnapshot; corrupt: boolean } {
    return readLocalSnapshotFromStorage(this.storage);
  }

  private safeGetItem(key: string): string | null {
    return safeStorageGetItem(this.storage, key);
  }

  private tryWriteLocalSnapshot(snapshot: PersistedMirrorSnapshot): boolean {
    try {
      this.storage.setItem(TOMBSTONES_KEY, JSON.stringify(snapshot.tombstones));
      this.storage.setItem(STORAGE_KEY, JSON.stringify(snapshot.records));
      return true;
    } catch {
      return false;
    }
  }

  private async safeMirrorRead(): Promise<PersistedMirrorSnapshot | null> {
    if (!this.mirror) return null;
    try {
      return await this.mirror.readSnapshot();
    } catch {
      return null;
    }
  }

  private async tryWriteMirrorSnapshot(snapshot: PersistedMirrorSnapshot): Promise<boolean> {
    if (!this.mirror) return false;
    try {
      await this.mirror.writeSnapshot(structuredClone(snapshot));
      return true;
    } catch {
      return false;
    }
  }
}
