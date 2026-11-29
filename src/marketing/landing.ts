import '../ui/styles/index.css';

const TOURNAMENTS_STORAGE_KEY = 'domino-tournament-manager::tournaments::v1';

function countSavedTournaments(): number {
  if (typeof window === 'undefined' || !window.localStorage) return 0;
  try {
    const raw = window.localStorage.getItem(TOURNAMENTS_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.keys(parsed as Record<string, unknown>).length;
    }
    return 0;
  } catch {
    return 0;
  }
}

function initReturningUserBanner(): void {
  const banner = document.querySelector<HTMLElement>('[data-returning-banner]');
  if (!banner) return;

  const count = countSavedTournaments();
  if (count <= 0) return;

  const countEl = banner.querySelector<HTMLElement>('[data-returning-count]');
  if (countEl) {
    countEl.textContent = String(count);
  }
  banner.classList.remove('hidden');
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initReturningUserBanner);
  } else {
    initReturningUserBanner();
  }
}
