import type { TournamentRecord } from '../application/ports/tournament-repository.js';

export interface PersistedMirrorSnapshot {
  records: Record<string, TournamentRecord>;
  tombstones: Record<string, string>;
}

export interface TournamentMirrorStore {
  readSnapshot(): Promise<PersistedMirrorSnapshot | null>;
  writeSnapshot(snapshot: PersistedMirrorSnapshot): Promise<void>;
}

const DB_NAME = 'domino-tournament-manager-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const SNAPSHOT_KEY = 'tournaments_v1';
const TOMBSTONES_KEY = 'tombstones_v1';

function isRecordMap(value: unknown): value is Record<string, TournamentRecord> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isTombstoneMap(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value).every((v) => typeof v === 'string');
}

/**
 * Browser IndexedDB mirror backing `BrowserLocalRepository` for larger capacity,
 * atomic snapshot + tombstone commits, and automatic healing if `localStorage` is evicted.
 */
export class IndexedDbTournamentMirror implements TournamentMirrorStore {
  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
    });
  }

  public async readSnapshot(): Promise<PersistedMirrorSnapshot | null> {
    if (typeof indexedDB === 'undefined') return null;

    let db: IDBDatabase | null = null;
    try {
      db = await this.openDb();
      return await new Promise<PersistedMirrorSnapshot | null>((resolve) => {
        const tx = db!.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const recReq = store.get(SNAPSHOT_KEY);
        const tombReq = store.get(TOMBSTONES_KEY);

        let recLoaded = false;
        let tombLoaded = false;
        let records: Record<string, TournamentRecord> | null = null;
        let tombstones: Record<string, string> | null = null;

        const maybeResolve = () => {
          if (!recLoaded || !tombLoaded) return;
          if (!records && !tombstones) {
            resolve(null);
            return;
          }
          resolve({
            records: records ?? {},
            tombstones: tombstones ?? {}
          });
        };

        recReq.onsuccess = () => {
          records = isRecordMap(recReq.result) ? recReq.result : null;
          recLoaded = true;
          maybeResolve();
        };
        recReq.onerror = () => {
          recLoaded = true;
          maybeResolve();
        };

        tombReq.onsuccess = () => {
          tombstones = isTombstoneMap(tombReq.result) ? tombReq.result : null;
          tombLoaded = true;
          maybeResolve();
        };
        tombReq.onerror = () => {
          tombLoaded = true;
          maybeResolve();
        };
      });
    } catch {
      return null;
    } finally {
      db?.close();
    }
  }

  public async writeSnapshot(snapshot: PersistedMirrorSnapshot): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      throw new Error('IndexedDB is not available.');
    }

    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(structuredClone(snapshot.records), SNAPSHOT_KEY);
        store.put(structuredClone(snapshot.tombstones), TOMBSTONES_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('IndexedDB write transaction failed.'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('IndexedDB write transaction aborted.'));
      });
    } finally {
      db.close();
    }
  }
}

export function createDefaultIndexedDbMirror(): TournamentMirrorStore | null {
  if (typeof indexedDB === 'undefined') return null;
  return new IndexedDbTournamentMirror();
}
