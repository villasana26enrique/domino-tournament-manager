export const THEME_STORAGE_KEY = 'domino_tm_theme_v1';

export type ThemeMode = 'dark' | 'light';

interface MinimalStorage {
  getItem: (key: string) => string | null;
}

interface DetectThemeInput {
  storage?: MinimalStorage | null;
}

/**
 * Defaults to `'dark'` unless the user explicitly persisted `'light'`.
 */
export function detectInitialTheme(input?: DetectThemeInput): ThemeMode {
  const storage =
    input?.storage !== undefined
      ? input.storage
      : typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : null;

  try {
    const saved = storage?.getItem(THEME_STORAGE_KEY);
    if (saved === 'light') {
      return 'light';
    }
  } catch {
    // Ignore storage read restrictions
  }

  return 'dark';
}

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

export function saveTheme(theme: ThemeMode): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write failures
    }
  }
  applyThemeToDocument(theme);
}
