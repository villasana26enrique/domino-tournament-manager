// @vitest-environment jsdom
import { cleanup, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TournamentService } from '../../src/application/tournament-service.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import { App } from '../../src/ui/App.js';

function createTestService(tag = 'scale-ui'): {
  service: TournamentService;
  repo: InMemoryTournamentRepository;
} {
  let seq = 1;
  let utc = 1_700_400_000_000;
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

describe('Phase 1 UI — Flexible Physical Tables, Jornada/Turno Clarity, and Roster Search', () => {
  it('supports arbitrary custom physical table counts (7, 15) and returning to unlimited in PreviewScreen', async () => {
    const user = userEvent.setup();
    const { service, repo } = createTestService('tables');

    const draft = await service.createDraft('Club 40 Parejas', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    const bulkPairs = Array.from(
      { length: 40 },
      (_, idx) => `J${idx * 2 + 1} / J${idx * 2 + 2}`
    ).join('\n');
    await service.addFixedPairsBulk(draft.id, bulkPairs);

    const view = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);
    await user.click((await view.findAllByRole('button', { name: /^Abrir$/i }))[0]!);
    await user.click(await view.findByRole('button', { name: /^Continuar$/i }));

    await user.click(view.getByText(/Ajustes del torneo/i));

    const modeSelect = view.getByLabelText(/Mesas físicas disponibles/i) as HTMLSelectElement;
    expect(modeSelect.value).toBe('unlimited');

    await user.selectOptions(modeSelect, 'custom');
    const numberInput = await view.findByLabelText(/Número de mesas físicas/i);

    await user.clear(numberInput);
    await user.type(numberInput, '7');
    expect((await repo.getById(draft.id))?.config.maxPhysicalTables).toBe(7);
    expect(view.getByText(/7 mesas · 3 turnos por jornada/i)).toBeInTheDocument();

    await user.clear(numberInput);
    await user.type(numberInput, '15');
    expect((await repo.getById(draft.id))?.config.maxPhysicalTables).toBe(15);
    expect(view.getByText(/15 mesas · 2 turnos por jornada/i)).toBeInTheDocument();

    await user.selectOptions(modeSelect, 'unlimited');
    expect((await repo.getById(draft.id))?.config.maxPhysicalTables).toBeNull();
    expect(view.queryByLabelText(/Número de mesas físicas/i)).not.toBeInTheDocument();
  });

  it('displays clear Jornada X de Y — Turno A de B headers, audit logs, and final stats in Spanish and English', async () => {
    const user = userEvent.setup();
    const { service } = createTestService('shifts-es');

    const draft = await service.createDraft('Suizo Turnos', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await service.addFixedPairsBulk(
      draft.id,
      'A1/A2\nB1/B2\nC1/C2\nD1/D2\nE1/E2\nF1/F2'
    );
    await service.setFixedPairsFormat(draft.id, 'swiss');
    await service.updateConfig(draft.id, { maxPhysicalTables: 2 }, 3);

    const view = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" showDemoTools />);
    await user.click((await view.findAllByRole('button', { name: /^Abrir$/i }))[0]!);
    await user.click(await view.findByRole('button', { name: /^Continuar$/i }));
    await user.click(await view.findByRole('button', { name: /Comenzar torneo/i }));

    // Turn 1 of 2 in Jornada 1 of 3
    expect(await view.findByText(/Jornada 1 de 3 — Turno 1 de 2 · Meta 100 pts/i)).toBeInTheDocument();
    expect(view.queryByText(/Ronda 1 de 6/i)).not.toBeInTheDocument();

    await user.click(view.getByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));

    // Turn 2 of 2 in Jornada 1 of 3
    expect(await view.findByText(/Jornada 1 de 3 — Turno 2 de 2 · Meta 100 pts/i)).toBeInTheDocument();
    expect(view.queryByText(/Ronda 2 de 6/i)).not.toBeInTheDocument();

    // Check audit tab references Jornada 1 · Turno 1 instead of Ronda 1
    await user.click(view.getByRole('button', { name: /Reglamento y auditoría/i }));
    expect(view.getAllByText(/Jornada 1 · Turno 1 · Mesa/i).length).toBeGreaterThan(0);
    expect(view.queryByText(/^Ronda 1 · Mesa/i)).not.toBeInTheDocument();

    await user.click(view.getByRole('button', { name: /^Mesas y resultados$/i }));
    await user.click(view.getByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));

    // Turn 1 of Jornada 2 of 3
    expect(await view.findByText(/Jornada 2 de 3 — Turno 1 de 2 · Meta 100 pts/i)).toBeInTheDocument();

    // Finish remaining turns and verify completed screen stats avoid "R1 Mesa"
    for (let step = 0; step < 3; step += 1) {
      await user.click(view.getByRole('button', { name: /Simular resultados/i }));
      await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));
    }
    await user.click(view.getByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Finalizar torneo/i }));

    expect((await view.findAllByText(/Pareja campeona|Empate en 1\.º puesto/i)).length).toBeGreaterThan(0);
    expect(view.getAllByText(/Jornada \d+ · Turno \d+ · Mesa \d+/i).length).toBeGreaterThan(0);
    expect(view.queryByText(/\bR\d+\s+Mesa\b/i)).not.toBeInTheDocument();
  });

  it('shows single-turn Swiss progress without Turn suffix and English Round/Turn labels cleanly', async () => {
    const user = userEvent.setup();
    const { service } = createTestService('shifts-en');

    const singleTurnDraft = await service.createDraft('Suizo Único', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await service.addFixedPairsBulk(singleTurnDraft.id, 'A1/A2\nB1/B2\nC1/C2\nD1/D2\nE1/E2\nF1/F2');
    await service.setFixedPairsFormat(singleTurnDraft.id, 'swiss');
    await service.updateConfig(singleTurnDraft.id, { maxPhysicalTables: null }, 3);
    await service.confirmAndStartTournament(singleTurnDraft.id);

    const viewEs = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);
    const singleCard = (await viewEs.findByText('Suizo Único')).closest('article')!;
    await user.click(within(singleCard).getByRole('button', { name: /Continuar torneo/i }));
    expect(await viewEs.findByText(/^Jornada 1 de 3 · Meta 100 pts$/i)).toBeInTheDocument();
    expect(viewEs.queryByText(/Ronda 1 de 3/i)).not.toBeInTheDocument();

    cleanup();

    const enDraft = await service.createDraft('English Shifts', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await service.addFixedPairsBulk(enDraft.id, 'P1A/P1B\nP2A/P2B\nP3A/P3B\nP4A/P4B\nP5A/P5B\nP6A/P6B');
    await service.setFixedPairsFormat(enDraft.id, 'swiss');
    await service.updateConfig(enDraft.id, { maxPhysicalTables: 2 }, 3);
    await service.confirmAndStartTournament(enDraft.id);

    const viewEn = render(<App service={service} runtimeLabel="Test" initialLocale="en" />);
    const enCard = (await viewEn.findByText('English Shifts')).closest('article')!;
    await user.click(within(enCard).getByRole('button', { name: /Continue tournament/i }));
    expect(await viewEn.findByText(/^Round 1 of 3 — Turn 1 of 2 · Target 100 pts$/i)).toBeInTheDocument();
  });

  it('filters large Individual (12+) and Fixed Pairs (10+) rosters by name or #number, hiding search on small rosters', async () => {
    const user = userEvent.setup();
    const { service } = createTestService('search');

    const smallInd = await service.createDraft('Small Ind', { modality: 'individual_rotating_pairs' });
    await service.addParticipantsBulk(smallInd.id, 'Uno\nDos\nTres\nCuatro');

    const viewSmall = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);
    await user.click((await viewSmall.findAllByRole('button', { name: /^Abrir$/i }))[0]!);
    expect(viewSmall.queryByPlaceholderText(/Buscar por nombre o #número/i)).not.toBeInTheDocument();

    cleanup();

    const largeInd = await service.createDraft('Large Ind', { modality: 'individual_rotating_pairs' });
    const raw12 = Array.from({ length: 12 }, (_, i) => `Jugador ${i + 1}`).join('\n');
    await service.addParticipantsBulk(largeInd.id, raw12);

    const viewInd = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);
    const largeCard = (await viewInd.findByText('Large Ind')).closest('article')!;
    await user.click(within(largeCard).getByRole('button', { name: /^Abrir$/i }));

    const indSearch = await viewInd.findByPlaceholderText(/Buscar por nombre o #número/i);
    await user.type(indSearch, '#12');
    expect(viewInd.getByText('Jugador 12')).toBeInTheDocument();
    expect(viewInd.queryByText('Jugador 11')).not.toBeInTheDocument();

    cleanup();

    const largePairs = await service.createDraft('Large Pairs', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    const raw10Pairs = Array.from({ length: 10 }, (_, i) => `SocioA ${i + 1} / SocioB ${i + 1}`).join('\n');
    await service.addFixedPairsBulk(largePairs.id, raw10Pairs);

    const viewPairs = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);
    const pairsCard = (await viewPairs.findByText('Large Pairs')).closest('article')!;
    await user.click(within(pairsCard).getByRole('button', { name: /^Abrir$/i }));

    const pairsSearch = await viewPairs.findByPlaceholderText(/Buscar por nombre o #número/i);
    await user.type(pairsSearch, '#10');
    expect(viewPairs.getByText('SocioA 10 / SocioB 10')).toBeInTheDocument();
    expect(viewPairs.queryByText('SocioA 9 / SocioB 9')).not.toBeInTheDocument();
  });
});
