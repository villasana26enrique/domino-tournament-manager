import { isTauriRuntime } from './runtime-repository.js';

export interface PersistentStorageResult {
  supported: boolean;
  persisted: boolean;
}

/**
 * Requests durable browser storage (`navigator.storage.persist()`) on web/PWA runtimes
 * so the OS avoids evicting tournament records when device free space runs low.
 */
export async function requestPersistentBrowserStorage(): Promise<PersistentStorageResult> {
  if (isTauriRuntime()) return { supported: false, persisted: false };
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false };
  }

  try {
    if (typeof navigator.storage.persisted === 'function') {
      const alreadyPersisted = await navigator.storage.persisted();
      if (alreadyPersisted) {
        return { supported: true, persisted: true };
      }
    }

    if (typeof navigator.storage.persist === 'function') {
      const granted = await navigator.storage.persist();
      return { supported: true, persisted: Boolean(granted) };
    }

    return { supported: false, persisted: false };
  } catch {
    return { supported: true, persisted: false };
  }
}
