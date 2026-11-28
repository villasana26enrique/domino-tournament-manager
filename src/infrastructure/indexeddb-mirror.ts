import type { TournamentRecord } from '../application/ports/tournament-repository.js';

export interface TournamentMirrorStore {
  readAll(): Promise<Record<string, TournamentRecord> | null>;
  writeAll(records: Record<string, TournamentRecord>): Promise<void>;
}

const DB_NAME = 'domino-tournament-manager-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const SNAPSHOT_KEY = 'tournaments_v1';

function isRecordMap(value: unknown): value is Record<string, TournamentRecord> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Browser IndexedDB mirror backing `BrowserLocalRepository` for larger capacity,
 * crash safety, and automatic healing if `localStorage` is evicted on mobile devices.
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

  public async readAll(): Promise<Record<string, TournamentRecord> | null> {
    if (typeof indexedDB === 'undefined') return null;

    let db: IDBDatabase | null = null;
    try {
      db = await this.openDb();
      return await new Promise<Record<string, TournamentRecord> | null>((resolve) => {
        const tx = db!.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(SNAPSHOT_KEY);
        req.onsuccess = () => {
          resolve(isRecordMap(req.result) ? req.result : null);
        };
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    } finally {
      db?.close();
    }
  }

  public async writeAll(records: Record<string, TournamentRecord>): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      throw new Error('IndexedDB is not available.');
    }

    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(structuredClone(records), SNAPSHOT_KEY);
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
