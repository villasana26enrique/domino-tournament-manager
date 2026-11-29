// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  detectInitialTheme,
  saveTheme
} from '../../src/infrastructure/theme-store.js';

beforeEach(() => {
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.classList.remove('dark');
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.classList.remove('dark');
  delete document.documentElement.dataset.theme;
});

describe('Theme Store (Dark Default & Persistent Switch — TDD)', () => {
  it('defaults to dark mode when storage is empty, null, or invalid, and respects saved light/dark choice', () => {
    const makeStorage = (val: string | null) => ({
      getItem: (key: string) => (key === THEME_STORAGE_KEY ? val : null)
    });

    expect(detectInitialTheme({ storage: null })).toBe('dark');
    expect(detectInitialTheme({ storage: makeStorage(null) })).toBe('dark');
    expect(detectInitialTheme({ storage: makeStorage('invalid') })).toBe('dark');
    expect(detectInitialTheme({ storage: makeStorage('dark') })).toBe('dark');
    expect(detectInitialTheme({ storage: makeStorage('light') })).toBe('light');
  });

  it('applies dark class on html element and persists selection via saveTheme', () => {
    applyThemeToDocument('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');

    saveTheme('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.dataset.theme).toBe('light');

    saveTheme('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
