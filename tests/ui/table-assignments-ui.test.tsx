// @vitest-environment jsdom
import { cleanup, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TournamentService } from '../../src/application/tournament-service.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import { App } from '../../src/ui/App.js';

function createTestService(tag = 'assign-ui'): {
  service: TournamentService;
  repo: InMemoryTournamentRepository;
} {
  let seq = 1;
  let utc = 1_700_800_000_000;
  const repo = new InMemoryTournamentRepository();
  const service = new TournamentService({
    repository: repo,
    generateId: (prefix) => `${prefix}-${tag}-${seq++}`,
    nowIso: () => new Date((utc += 1000)).toISOString(),
    nowUtcMs: () => (utc += 1000)
  });
  return { service, repo };
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('Table Assignments UI & Optional Printing (PR-D TDD — ES & EN)', () => {
  it('shows Ver asignaciones, searches by name/code, toggles Jornada completa, offers secondary PDFs, and completes without printing', async () => {
    const user = userEvent.setup();
    const { service, repo } = createTestService('es');

    const draft = await service.createDraft('Copa Asignaciones 10P');
    const names = Array.from({ length: 10 }, (_, idx) => `Socio ${idx + 1}`).join('\n');
    await service.addParticipantsBulk(draft.id, names);
    await service.updateConfig(draft.id, { maxPhysicalTables: 1 }, 2);
    await service.confirmAndStartTournament(draft.id);

    const view = render(
      <App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" showDemoTools />
    );

    await user.click((await view.findAllByRole('button', { name: /Continuar torneo/i }))[0]!);
    expect(await view.findByText(/Jornada 1 de 2 — Turno 1 de 2/i)).toBeInTheDocument();

    // Open Ver asignaciones modal
    const viewAssignBtn = view.getByRole('button', { name: /Ver asignaciones/i });
    await user.click(viewAssignBtn);

    const dialog = await view.findByRole('dialog');
    expect(within(dialog).getByText(/Asignaciones de mesas/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Descargar PDF de mesas/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Listado general PDF/i })).toBeInTheDocument();

    // Toggle full jornada (shows 2 tables + 2 byes)
    await user.click(within(dialog).getByRole('button', { name: /Jornada completa/i }));
    expect(within(dialog).getByText(/Descargar PDF de mesas \(2 hojas\)/i)).toBeInTheDocument();

    // Filter by Turno 2 and by player name
    const searchInput = within(dialog).getByPlaceholderText(/Buscar por nombre/i);
    await user.type(searchInput, 'Turno 2');
    expect(within(dialog).getByText(/^Turno 2$/i)).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Turno 1$/i)).not.toBeInTheDocument();

    await user.clear(searchInput);
    const firstSeatCode = within(within(dialog).getAllByRole('article')[0]!).getAllByText(/^\d+[AB]$/)[0]!
      .textContent!;
    await user.type(searchInput, firstSeatCode);
    expect(within(dialog).getByText(firstSeatCode)).toBeInTheDocument();
    expect(within(dialog).getAllByRole('article')).toHaveLength(1);

    // Close assignments modal without printing -> complete tournament digitally
    await user.click(within(dialog).getByRole('button', { name: /Cerrar/i }));
    expect(view.queryByRole('dialog')).not.toBeInTheDocument();

    for (let i = 0; i < 3; i += 1) {
      await user.click(view.getByRole('button', { name: /Simular resultados/i }));
      await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));
    }
    await user.click(view.getByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Finalizar torneo/i }));

    expect((await view.findAllByText(/Campeón Individual|Empate en 1\.º puesto/i)).length).toBeGreaterThan(0);
    expect((await repo.list())[0]!.status).toBe('completed');
  });

  it('renders English View assignments & PDF labels for Fixed Pairs Swiss tournaments', async () => {
    const user = userEvent.setup();
    const { service } = createTestService('en');

    const draft = await service.createDraft('EN Pairs Assignments', { modality: 'fixed_pairs' });
    await service.addFixedPairsBulk(
      draft.id,
      'Ana / Luis\nCarlos / Maria\nPedro / Sofia\nDiego / Elena\nMario / Lucia'
    );
    await service.setFixedPairsFormat(draft.id, 'swiss');
    await service.updateConfig(draft.id, { maxPhysicalTables: 1 }, 3);
    await service.confirmAndStartTournament(draft.id);

    const view = render(
      <App service={service} runtimeLabel="Test environment" initialLocale="en" showDemoTools />
    );

    await user.click((await view.findAllByRole('button', { name: /Continue tournament/i }))[0]!);
    const btn = await view.findByRole('button', { name: /View assignments/i });
    await user.click(btn);

    const dialog = await view.findByRole('dialog');
    expect(within(dialog).getByText(/Table assignments/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Download Table Sheets PDF/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Master List PDF/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Full round/i })).toBeInTheDocument();
  });
});
