// @vitest-environment jsdom
import { cleanup, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TournamentService } from '../../src/application/tournament-service.js';
import { APP_VERSION } from '../../src/infrastructure/app-metadata.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import { THEME_STORAGE_KEY } from '../../src/infrastructure/theme-store.js';
import { LOCALE_STORAGE_KEY } from '../../src/i18n/locale.js';
import { App } from '../../src/ui/App.js';

function mockNavigatorLanguages(langs: string[]) {
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(langs);
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue(langs[0] ?? 'en-US');
}

function createTestService(tag = 'i18n'): TournamentService {
  let seq = 1;
  return new TournamentService({
    repository: new InMemoryTournamentRepository(),
    generateId: (prefix) => `${prefix}-${tag}-${seq++}`,
    nowIso: () => '2026-11-27T19:30:00.000Z',
    nowUtcMs: () => 1_700_000_000_000
  });
}

beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.classList.remove('dark');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.classList.remove('dark');
  delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
});

describe('Bilingual EN/ES UI & Auto-detection (TDD)', () => {
  it('renders English by default for en-US, shows English bracket & standings, and toggles to ES persistently', async () => {
    mockNavigatorLanguages(['en-US', 'en']);
    const user = userEvent.setup();
    const service = createTestService('en');

    const trn = await service.createDraft('Saturday Club Open');
    await service.addParticipantsBulk(trn.id, 'Alice\nBob\nCharlie\nDiana\nEvan\nFrank');
    await service.updateConfig(trn.id, { format: 'qualifying_elimination' });
    await service.confirmAndStartTournament(trn.id);

    const view = render(<App service={service} runtimeLabel="Local browser storage" />);

    expect(await view.findByText('Run your domino tournament in minutes')).toBeInTheDocument();
    expect(view.getByRole('button', { name: /Create tournament/i })).toBeInTheDocument();
    expect(view.queryByRole('button', { name: /Protect with PIN/i })).not.toBeInTheDocument();
    expect(view.queryByText(/Offline-first/i)).not.toBeInTheDocument();
    expect(view.queryByText('Local browser storage')).not.toBeInTheDocument();
    expect(view.container.querySelector('img[src="./icons/logo-128.png"]')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');

    const footer = view.getByRole('contentinfo');
    expect(footer).toHaveClass('no-print');
    expect(within(footer).getByText(new RegExp(`v${APP_VERSION}`))).toBeInTheDocument();
    expect(within(footer).getByText(/2026/)).toBeInTheDocument();
    expect(within(footer).getByText(/Enrique Villasana/)).toBeInTheDocument();
    expect(within(footer).getByText(/All rights reserved/)).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'About' })).toHaveAttribute('href', './en/');
    expect(within(footer).getByRole('link', { name: 'Tournament Guide' })).toHaveAttribute(
      'href',
      './en/guide/'
    );

    // Defaults to dark mode and toggles to light mode persistently
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    await user.click(view.getByRole('button', { name: /Switch to light mode/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    await user.click(view.getByRole('button', { name: /Switch to dark mode/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Enter tournament and verify English bracket + projection + standings
    await user.click(view.getByRole('button', { name: /Continue tournament/i }));
    await user.click(view.getByRole('button', { name: /^Bracket$/i }));
    expect(view.getByText(/Qualification zone \(Top 4\)/i)).toBeInTheDocument();

    await user.click(view.getByRole('button', { name: /^Standings$/i }));
    expect(view.getByRole('columnheader', { name: /^Player$/i })).toBeInTheDocument();
    expect(view.getByRole('columnheader', { name: /^Diff$/i })).toBeInTheDocument();

    await user.click(view.getByRole('button', { name: /Projection mode/i }));
    await user.click(view.getByRole('button', { name: /Live bracket/i }));
    expect(view.getAllByText(/Road to the Final/i).length).toBeGreaterThan(0);
    await user.click(view.getByRole('button', { name: /Exit projection/i }));

    // Toggle ES in header -> immediately translates UI & persists to localStorage
    await user.click(view.getByRole('button', { name: /^ES$/ }));
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(view.getByRole('button', { name: /Mesas y resultados/i })).toBeInTheDocument();
    expect(view.getByRole('button', { name: /^Llave$/i })).toBeInTheDocument();

    // Switch back to EN -> works cleanly
    await user.click(view.getByRole('button', { name: /^EN$/ }));
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(view.getByRole('button', { name: /Tables & results/i })).toBeInTheDocument();
  });

  it('auto-detects Spanish when browser language is es-VE and allows switching to EN', async () => {
    mockNavigatorLanguages(['es-VE', 'en-US']);
    const user = userEvent.setup();
    const service = createTestService('es');

    const view = render(<App service={service} runtimeLabel="Almacenamiento local" />);
    expect(await view.findByText('Organiza tu torneo de dominó en minutos')).toBeInTheDocument();
    expect(view.getByRole('button', { name: /Crear torneo/i })).toBeInTheDocument();

    const footer = view.getByRole('contentinfo');
    expect(footer).toHaveClass('no-print');
    expect(within(footer).getByText(new RegExp(`v${APP_VERSION}`))).toBeInTheDocument();
    expect(within(footer).getByText(/Enrique Villasana/)).toBeInTheDocument();
    expect(within(footer).getByText(/Todos los derechos reservados/)).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'Acerca de' })).toHaveAttribute(
      'href',
      './?view=landing'
    );
    expect(within(footer).getByRole('link', { name: 'Guía de torneos' })).toHaveAttribute(
      'href',
      './guia/'
    );

    await user.click(view.getByRole('button', { name: /^EN$/ }));
    expect(view.getByText('Run your domino tournament in minutes')).toBeInTheDocument();

    const toggleGroup = view.getByRole('group', { name: /Language|Idioma/i });
    expect(within(toggleGroup).getByRole('button', { name: 'EN' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('hides web landing links in footer when running inside Tauri desktop runtime', async () => {
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    mockNavigatorLanguages(['es-VE']);
    const service = createTestService('tauri');
    const view = render(<App service={service} runtimeLabel="SQLite local (Tauri)" />);

    expect(await view.findByText('Organiza tu torneo de dominó en minutos')).toBeInTheDocument();
    const footer = view.getByRole('contentinfo');
    expect(within(footer).queryByRole('link', { name: 'Acerca de' })).not.toBeInTheDocument();
    expect(within(footer).queryByRole('link', { name: 'Guía de torneos' })).not.toBeInTheDocument();
  });
});
