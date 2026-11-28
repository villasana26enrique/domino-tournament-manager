import type {
  TournamentRecord,
  TournamentRepository
} from '../application/ports/tournament-repository.js';
import {
  createDefaultIndexedDbMirror,
  type TournamentMirrorStore
} from './indexeddb-mirror.js';

const STORAGE_KEY = 'domino-tournament-manager::tournaments::v1';

function normalizeRecord(raw: TournamentRecord): TournamentRecord {
  return {
    ...raw,
    resultAuditLogs: Array.isArray(raw.resultAuditLogs) ? raw.resultAuditLogs : [],
    finalChampion: raw.finalChampion ?? null
  };
}

function mergeMaps(
  localMap: Record<string, TournamentRecord>,
  mirrorMap: Record<string, TournamentRecord> | null
): {
  merged: Record<string, TournamentRecord>;
  recoveredFromMirror: boolean;
  needsMirrorSeed: boolean;
} {
  const merged: Record<string, TournamentRecord> = {};
  let recoveredFromMirror = false;
  let needsMirrorSeed = false;

  for (const [id, record] of Object.entries(localMap)) {
    merged[id] = normalizeRecord(structuredClone(record));
  }

  if (!mirrorMap) {
    if (Object.keys(localMap).length > 0) {
      needsMirrorSeed = true;
    }
    return { merged, recoveredFromMirror, needsMirrorSeed };
  }

  for (const [id, mirrorRecord] of Object.entries(mirrorMap)) {
    const localRecord = merged[id];
    if (!localRecord) {
      merged[id] = normalizeRecord(structuredClone(mirrorRecord));
      recoveredFromMirror = true;
    } else if ((mirrorRecord.updatedAt ?? '') > (localRecord.updatedAt ?? '')) {
      merged[id] = normalizeRecord(structuredClone(mirrorRecord));
      recoveredFromMirror = true;
    }
  }

  for (const [id, localRecord] of Object.entries(merged)) {
    const mirrorRecord = mirrorMap[id];
    if (!mirrorRecord || (localRecord.updatedAt ?? '') > (mirrorRecord.updatedAt ?? '')) {
      needsMirrorSeed = true;
      break;
    }
  }

  return { merged, recoveredFromMirror, needsMirrorSeed };
}

export class BrowserLocalRepository implements TournamentRepository {
  private readonly storage: Storage;
  private readonly mirror: TournamentMirrorStore | null;
  private cache: Record<string, TournamentRecord> | null = null;
  private hydrationPromise: Promise<Record<string, TournamentRecord>> | null = null;

  constructor(
    storage: Storage = window.localStorage,
    mirror?: TournamentMirrorStore | null
  ) {
    this.storage = storage;
    this.mirror = mirror === undefined ? createDefaultIndexedDbMirror() : mirror;
  }

  public async save(record: TournamentRecord): Promise<void> {
    const map = await this.ensureHydrated();
    map[record.id] = normalizeRecord(structuredClone(record));

    const localOk = this.tryWriteLocal(map);
    const mirrorOk = await this.tryWriteMirror(map);

    if (!localOk && !mirrorOk) {
      throw new Error('Failed to persist tournament record to localStorage and IndexedDB mirror.');
    }
  }

  public async getById(id: string): Promise<TournamentRecord | null> {
    const map = await this.ensureHydrated();
    const found = map[id];
    return found ? normalizeRecord(structuredClone(found)) : null;
  }

  public async list(): Promise<TournamentRecord[]> {
    const map = await this.ensureHydrated();
    return Object.values(map)
      .map((item) => normalizeRecord(structuredClone(item)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async delete(id: string): Promise<void> {
    const map = await this.ensureHydrated();
    delete map[id];
    this.tryWriteLocal(map);
    await this.tryWriteMirror(map);
  }

  private async ensureHydrated(): Promise<Record<string, TournamentRecord>> {
    if (this.cache) return this.cache;
    if (this.hydrationPromise) return this.hydrationPromise;

    this.hydrationPromise = (async () => {
      const localMap = this.readAllLocal();
      const mirrorMap = await this.safeMirrorRead();
      const { merged, recoveredFromMirror, needsMirrorSeed } = mergeMaps(localMap, mirrorMap);

      if (recoveredFromMirror) {
        this.tryWriteLocal(merged);
      }
      if (needsMirrorSeed && this.mirror) {
        await this.tryWriteMirror(merged);
      }

      this.cache = merged;
      return merged;
    })().finally(() => {
      this.hydrationPromise = null;
    });

    return this.hydrationPromise;
  }

  private readAllLocal(): Record<string, TournamentRecord> {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, TournamentRecord>;
      }
      return {};
    } catch {
      return {};
    }
  }

  private tryWriteLocal(map: Record<string, TournamentRecord>): boolean {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(map));
      return true;
    } catch {
      return false;
    }
  }

  private async safeMirrorRead(): Promise<Record<string, TournamentRecord> | null> {
    if (!this.mirror) return null;
    try {
      return await this.mirror.readAll();
    } catch {
      return null;
    }
  }

  private async tryWriteMirror(map: Record<string, TournamentRecord>): Promise<boolean> {
    if (!this.mirror) return false;
    try {
      await this.mirror.writeAll(structuredClone(map));
      return true;
    } catch {
      return false;
    }
  }
}
