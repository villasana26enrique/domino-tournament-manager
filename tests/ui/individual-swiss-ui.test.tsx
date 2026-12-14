// @vitest-environment jsdom
import { cleanup, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TournamentService } from '../../src/application/tournament-service.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import { App } from '../../src/ui/App.js';

function createTestService(tag = 'ind-swiss-ui'): {
  service: TournamentService;
  repo: InMemoryTournamentRepository;
} {
  let seq = 1;
  let utc = 1_700_700_000_000;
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

describe('Individual Swiss UI (PR-C TDD — ES & EN)', () => {
  it('offers only Método suizo and Clasificatoria + eliminación, configures jornadas/tables, runs Jornada/Turno progression without Buchholz, and completes cleanly', async () => {
    const user = userEvent.setup();
    const { service, repo } = createTestService('es');

    const view = render(
      <App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" showDemoTools />
    );

    await user.type(await view.findByLabelText(/Nombre del torneo/i), 'Suizo Ind 8P');
    await user.click(view.getByRole('button', { name: /Crear torneo/i }));

    await user.click(view.getByRole('button', { name: /^Pegar lista$/i }));
    await user.type(
      view.getByLabelText(/Pegar lista de jugadores/i),
      'J1\nJ2\nJ3\nJ4\nJ5\nJ6\nJ7\nJ8'
    );
    await user.click(view.getByRole('button', { name: /^Agregar lista$/i }));
    await user.click(view.getByRole('button', { name: /^Continuar$/i }));

    // Only 2 format options exist (no Por rondas)
    const formatSection = await view.findByTestId('preview-format-section');
    expect(within(formatSection).getAllByRole('button')).toHaveLength(2);
    expect(within(formatSection).getByRole('button', { name: /Método suizo/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(within(formatSection).queryByText(/Por rondas/i)).not.toBeInTheDocument();

    // Settings expose Cantidad de jornadas & flexible physical tables without Generación de cruces
    await user.click(view.getByText(/Ajustes del torneo/i));
    expect(view.queryByLabelText(/Generación de cruces/i)).not.toBeInTheDocument();

    const roundsSelect = view.getByLabelText(/Cantidad de jornadas/i) as HTMLSelectElement;
    expect(roundsSelect.value).toBe('3');

    const tablesMode = view.getByLabelText(/Mesas físicas disponibles/i) as HTMLSelectElement;
    await user.selectOptions(tablesMode, 'custom');
    const tablesCount = await view.findByLabelText(/Número de mesas físicas/i);
    await user.clear(tablesCount);
    await user.type(tablesCount, '1');
    expect(view.getByText(/1 mesa · 2 turnos por jornada/i)).toBeInTheDocument();

    await user.click(view.getByRole('button', { name: /Comenzar torneo/i }));
    expect(await view.findByText(/Jornada 1 de 3 — Turno 1 de 2 · Meta 100 pts/i)).toBeInTheDocument();

    // Play Turn 1 -> Turn 2
    await user.click(view.getByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));
    expect(await view.findByText(/Jornada 1 de 3 — Turno 2 de 2 · Meta 100 pts/i)).toBeInTheDocument();
    expect(view.getByText(/Corregir turnos anteriores de esta jornada/i)).toBeInTheDocument();

    // Advance to Jornada 2 and verify StandingsTable has NO Rivales column
    await user.click(view.getByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));
    expect(await view.findByText(/Jornada 2 de 3 — Turno 1 de 2 · Meta 100 pts/i)).toBeInTheDocument();

    await user.click(view.getByRole('button', { name: /^Clasificación$/i }));
    expect(view.queryByRole('columnheader', { name: /^Rivales$/i })).not.toBeInTheDocument();

    // Exit home -> card shows "Sistema suizo" badge
    await user.click(view.getByRole('button', { name: /^Salir al inicio$/i }));
    await user.click(
      within(await view.findByRole('dialog')).getByRole('button', { name: /Sí, salir al inicio/i })
    );
    const homeCard = (await view.findByText('Suizo Ind 8P')).closest('article')!;
    expect(homeCard).toHaveTextContent(/Sistema suizo/i);

    await user.click(within(homeCard).getByRole('button', { name: /Continuar torneo/i }));

    // Finish remaining 3 turns (J2 T2, J3 T1, J3 T2)
    for (let i = 0; i < 3; i += 1) {
      await user.click(view.getByRole('button', { name: /Simular resultados/i }));
      await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));
    }
    await user.click(view.getByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Finalizar torneo/i }));

    expect((await view.findAllByText(/Campeón Individual|Empate en 1\.º puesto/i)).length).toBeGreaterThan(0);
    expect(view.queryByRole('columnheader', { name: /^Rivales$/i })).not.toBeInTheDocument();
    expect((await repo.list())[0]!.status).toBe('completed');
  });

  it('works for odd mod-4 count (10 players -> 2 byes) and renders English Swiss System labels', async () => {
    const user = userEvent.setup();
    const { service } = createTestService('en');

    const draft = await service.createDraft('EN Ind Swiss 10P');
    const raw10 = Array.from({ length: 10 }, (_, i) => `Player ${i + 1}`).join('\n');
    await service.addParticipantsBulk(draft.id, raw10);
    await service.updateConfig(draft.id, { maxPhysicalTables: 1 }, 3);

    const view = render(<App service={service} runtimeLabel="Test" initialLocale="en" />);
    await user.click((await view.findAllByRole('button', { name: /^Open$/i }))[0]!);
    await user.click(await view.findByRole('button', { name: /^Continue$/i }));

    const formatSection = await view.findByTestId('preview-format-section');
    expect(within(formatSection).getByRole('button', { name: /Swiss System/i })).toBeEnabled();
    expect(within(formatSection).getByText(/2 rotating byes/i)).toBeInTheDocument();

    await user.click(view.getByRole('button', { name: /Start tournament/i }));
    expect(await view.findByText(/Round 1 of 3 — Turn 1 of 2 · Target 100 pts/i)).toBeInTheDocument();
  });
});
