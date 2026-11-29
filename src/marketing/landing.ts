import '../ui/styles/index.css';
import {
  applyThemeToDocument,
  detectInitialTheme,
  saveTheme,
  type ThemeMode
} from '../infrastructure/theme-store.js';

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

function syncThemeToggleButtons(theme: ThemeMode): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]');
  const isEs = document.documentElement.lang.toLowerCase().startsWith('es');

  for (const btn of buttons) {
    const label =
      theme === 'dark'
        ? isEs
          ? 'Cambiar a modo claro'
          : 'Switch to light mode'
        : isEs
          ? 'Cambiar a modo oscuro'
          : 'Switch to dark mode';

    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');

    const sunIcon = btn.querySelector<HTMLElement>('[data-theme-icon="sun"]');
    const moonIcon = btn.querySelector<HTMLElement>('[data-theme-icon="moon"]');
    if (sunIcon) sunIcon.classList.toggle('hidden', theme !== 'dark');
    if (moonIcon) moonIcon.classList.toggle('hidden', theme === 'dark');
  }
}

function initThemeToggle(): void {
  let currentTheme = detectInitialTheme();
  applyThemeToDocument(currentTheme);
  syncThemeToggleButtons(currentTheme);

  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]');
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
      saveTheme(currentTheme);
      syncThemeToggleButtons(currentTheme);
    });
  }
}

function initMarketingPage(): void {
  initThemeToggle();
  initReturningUserBanner();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMarketingPage);
  } else {
    initMarketingPage();
  }
}
