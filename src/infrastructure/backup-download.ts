import type { TournamentBackupPayload } from '../application/tournament-service.js';
import type { Locale } from '../i18n/locale.js';

/**
 * Triggers a JSON download of the given tournament backup payload when running in a browser DOM.
 */
export function downloadBackupPayloadFile(
  payload: TournamentBackupPayload,
  locale: Locale
): string {
  const prefix = locale === 'en' ? 'domino-backup' : 'respaldo-domino';
  const filename = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;
  const json = JSON.stringify(payload, null, 2);

  if (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return filename;
}
