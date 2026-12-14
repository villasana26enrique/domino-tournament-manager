// @vitest-environment jsdom
import { cleanup, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SwissPairingError } from '../../src/core/index.js';
import { TournamentService } from '../../src/application/tournament-service.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import { App } from '../../src/ui/App.js';

function createTestService(tag = 'swiss-ui'): {
  service: TournamentService;
  repo: InMemoryTournamentRepository;
} {
  let seq = 1;
  let utc = 1_700_200_000_000;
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

describe('Fixed Pairs Swiss UI & Exceptional Early Termination (TDD)', () => {
  function assertSwissStandingsTableAlignment(container: HTMLElement): string[] {
    const table = container.querySelector('table');
    expect(table).not.toBeNull();
    const headers = table!.querySelectorAll('thead th');
    expect(headers).toHaveLength(12);

    const rows = Array.from(table!.querySelectorAll('tbody tr'));
    expect(rows.length).toBeGreaterThan(0);

    return rows.map((tr) => {
      const cells = Array.from(tr.querySelectorAll('td'));
      expect(cells).toHaveLength(12);
      const buchholzText = cells[6]!.textContent?.trim() ?? '';
      const winPctText = cells[7]!.textContent?.trim() ?? '';
      expect(buchholzText).toMatch(/^\d+(\.\d+)?$/);
      expect(winPctText).toMatch(/%$/);
      return buchholzText;
    });
  }

  it('allows switching to Swiss in PreviewScreen, configures jornadas in settings, shows Rivales column, and finishes cleanly', async () => {
    const user = userEvent.setup();
    const { service, repo } = createTestService('es');

    const view = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" showDemoTools />);

    await user.click(await view.findByRole('radio', { name: 'Por parejas' }));
    await user.type(view.getByLabelText(/Nombre del torneo/i), 'Copa Suizo UI');
    await user.click(view.getByRole('button', { name: /Crear torneo/i }));

    await user.click(view.getByRole('button', { name: /Pegar lista de parejas/i }));
    await user.type(
      view.getByLabelText(/Pegar lista de parejas/i),
      'José / Pedro\nLuis / Carlos\nMiguel / Ramón\nAna / María'
    );
    await user.click(view.getByRole('button', { name: /Agregar parejas en bloque/i }));
    await user.click(view.getByRole('button', { name: /Continuar/i }));

    const swissBtn = await view.findByRole('button', { name: /Sistema suizo/i });
    expect(swissBtn).toBeEnabled();
    await user.click(swissBtn);

    // Full schedule collapsible is hidden in progressive Swiss
    expect(view.queryByText(/Calendario completo todos contra todos/i)).not.toBeInTheDocument();

    // Open Ajustes del torneo -> select jornadas
    await user.click(view.getByText(/Ajustes del torneo/i));
    const roundsSelect = view.getByLabelText(/Cantidad de jornadas/i) as HTMLSelectElement;
    expect(roundsSelect.value).toBe('3');
    await user.selectOptions(roundsSelect, '2');
    expect(roundsSelect.value).toBe('2');

    await user.click(view.getByRole('button', { name: /Comenzar torneo/i }));
    expect(await view.findByText(/Torneo iniciado/i)).toBeInTheDocument();

    // Play 2 jornadas
    await user.click(view.getByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));
    await user.click(view.getByRole('button', { name: /Simular resultados/i }));

    // Check Clasificación tab shows Rivales column and aligned cells while active
    await user.click(view.getByRole('button', { name: /^Clasificación$/i }));
    expect(view.getByRole('columnheader', { name: /^Rivales$/i })).toBeInTheDocument();
    assertSwissStandingsTableAlignment(view.container);

    await user.click(view.getByRole('button', { name: /^Mesas y resultados$/i }));
    await user.click(await view.findByRole('button', { name: /Finalizar torneo/i }));

    expect((await view.findAllByText(/Pareja campeona|Empate en 1\.º puesto/i)).length).toBeGreaterThan(0);
    expect(view.getByRole('columnheader', { name: /^Rivales$/i })).toBeInTheDocument();

    const completedBuchholzTexts = assertSwissStandingsTableAlignment(view.container);
    const savedTournaments = await repo.list();
    const expectedStandings = service.computeFixedPairStandingsForRecord(savedTournaments[0]!);
    expect(completedBuchholzTexts).toEqual(
      expectedStandings.map((row) => String(row.buchholz ?? 0))
    );
  });

  it('shows Recommended badge from 7+ pairs and Opp column in English', async () => {
    const user = userEvent.setup();
    const { service } = createTestService('en');

    const draft = await service.createDraft('EN Swiss 8P', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await service.addFixedPairsBulk(
      draft.id,
      'P1A/P1B\nP2A/P2B\nP3A/P3B\nP4A/P4B\nP5A/P5B\nP6A/P6B\nP7A/P7B\nP8A/P8B'
    );

    const view = render(<App service={service} runtimeLabel="Test" initialLocale="en" showDemoTools />);
    await user.click((await view.findAllByRole('button', { name: /^Open$/i }))[0]!);
    await user.click(await view.findByRole('button', { name: /^Continue$/i }));

    const swissCard = await view.findByRole('button', { name: /Swiss System/i });
    expect(within(swissCard).getByText(/Recommended/i)).toBeInTheDocument();

    await user.click(swissCard);
    await user.click(await view.findByRole('button', { name: /Start tournament/i }));
    await user.click(await view.findByRole('button', { name: /Standings/i }));
    expect(view.getByRole('columnheader', { name: /^Opp$/i })).toBeInTheDocument();
    assertSwissStandingsTableAlignment(view.container);
  });

  it('displays Swiss format label instead of Round Robin on HomeScreen cards in ES and EN', async () => {
    const { service } = createTestService('home-label');
    const draft = await service.createDraft('Suizo Home Card', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await service.addFixedPairsBulk(draft.id, 'A1/A2\nB1/B2\nC1/C2\nD1/D2');
    await service.setFixedPairsFormat(draft.id, 'swiss');

    const viewEs = render(
      <App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />
    );
    const headingEs = await viewEs.findByRole('heading', { name: 'Suizo Home Card' });
    const cardEs = headingEs.closest('article')!;
    expect(within(cardEs).getByText(/Sistema suizo/i)).toBeInTheDocument();
    expect(within(cardEs).queryByText(/Todos contra todos/i)).not.toBeInTheDocument();

    cleanup();

    const viewEn = render(<App service={service} runtimeLabel="Test" initialLocale="en" />);
    const headingEn = await viewEn.findByRole('heading', { name: 'Suizo Home Card' });
    const cardEn = headingEn.closest('article')!;
    expect(within(cardEn).getByText(/Swiss System/i)).toBeInTheDocument();
    expect(within(cardEn).queryByText(/Round Robin/i)).not.toBeInTheDocument();
  });

  it('renders Format selector above Round 1 preview tables in PreviewScreen (Fixed Pairs and Individual)', async () => {
    const user = userEvent.setup();
    const { service } = createTestService('format-top');

    // Fixed Pairs preview
    const fpDraft = await service.createDraft('Parejas Arriba', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await service.addFixedPairsBulk(fpDraft.id, 'A1/A2\nB1/B2\nC1/C2\nD1/D2');

    const fpView = render(
      <App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />
    );
    await user.click((await fpView.findAllByRole('button', { name: /^Abrir$/i }))[0]!);
    await user.click(await fpView.findByRole('button', { name: /^Continuar$/i }));

    const fpFormat = await fpView.findByTestId('preview-format-section');
    const fpTables = await fpView.findByTestId('preview-initial-tables-section');
    expect(fpFormat.compareDocumentPosition(fpTables) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    cleanup();

    // Individual preview
    const indDraft = await service.createDraft('Individual Arriba', {
      modality: 'individual_rotating_pairs'
    });
    await service.addParticipantsBulk(indDraft.id, 'P1\nP2\nP3\nP4\nP5\nP6\nP7\nP8');

    const indView = render(
      <App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />
    );
    const indHeading = await indView.findByRole('heading', { name: 'Individual Arriba' });
    await user.click(within(indHeading.closest('article')!).getByRole('button', { name: /^Abrir$/i }));
    await user.click(await indView.findByRole('button', { name: /^Continuar$/i }));

    const indFormat = await indView.findByTestId('preview-format-section');
    const indTables = await indView.findByTestId('preview-initial-tables-section');
    expect(
      indFormat.compareDocumentPosition(indTables) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('blocks duplicate active/draft tournament names inline in HomeScreen (ES & EN) while allowing reuse of completed tournament names', async () => {
    const user = userEvent.setup();
    const { service, repo } = createTestService('dup-home');

    await service.createDraft('Copa Sábado');
    const completedDraft = await service.createDraft('Copa Pasada');
    await service.addParticipantsBulk(completedDraft.id, 'J1\nJ2\nJ3\nJ4');
    const startedCompleted = await service.confirmAndStartTournament(completedDraft.id);
    await repo.save({
      ...startedCompleted,
      status: 'completed',
      completedAt: '2026-12-01T12:00:00.000Z'
    });

    const viewEs = render(
      <App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />
    );
    const nameInputEs = await viewEs.findByLabelText(/Nombre del torneo/i);
    await user.type(nameInputEs, '  copa sábado ');
    await user.click(viewEs.getByRole('button', { name: /Crear torneo/i }));

    const alertEs = await viewEs.findByRole('alert');
    expect(alertEs.textContent).toMatch(/Ya existe un torneo activo o en borrador/i);
    expect((nameInputEs as HTMLInputElement).value).toBe('  copa sábado ');
    expect(viewEs.queryByRole('heading', { name: /Participantes/i })).not.toBeInTheDocument();

    // Reuse completed name -> succeeds cleanly
    await user.clear(nameInputEs);
    await user.type(nameInputEs, 'Copa Pasada');
    await user.click(viewEs.getByRole('button', { name: /Crear torneo/i }));
    expect(await viewEs.findByRole('heading', { name: /Participantes/i })).toBeInTheDocument();

    cleanup();

    const viewEn = render(<App service={service} runtimeLabel="Test" initialLocale="en" />);
    const nameInputEn = await viewEn.findByLabelText(/Tournament name/i);
    await user.type(nameInputEn, 'COPA SÁBADO');
    await user.click(viewEn.getByRole('button', { name: /Create tournament/i }));

    const alertEn = await viewEn.findByRole('alert');
    expect(alertEn.textContent).toMatch(/already exists/i);
    expect((nameInputEn as HTMLInputElement).value).toBe('COPA SÁBADO');
  });

  it('offers explicit 2-step early termination ONLY on proven_impossible, never on search_limit_exceeded', async () => {
    const user = userEvent.setup();
    const { service, repo } = createTestService('early-ui');

    const draft = await service.createDraft('K33 UI Test', {
      modality: 'fixed_pairs',
      pairFormationMode: 'manual'
    });
    await service.addFixedPairsBulk(draft.id, 'A1/A2\nB1/B2\nC1/C2\nD1/D2\nE1/E2\nF1/F2');
    await service.setFixedPairsFormat(draft.id, 'swiss');
    await service.updateConfig(draft.id, {}, 5);
    const started = await service.confirmAndStartTournament(draft.id);
    const pairs = started.fixedPairs!;

    // First verify search_limit_exceeded does NOT show early termination CTA
    const spyLimit = vi
      .spyOn(service, 'completeRoundAndAdvance')
      .mockRejectedValueOnce(new SwissPairingError('search_limit_exceeded', 'Límite de exploración alcanzado'));

    const played1 = await service.simulateCurrentRoundResults(started.id);
    const view = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);
    await user.click((await view.findAllByRole('button', { name: /Continuar torneo/i }))[0]!);
    await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));

    expect(await view.findByText(/Límite de exploración alcanzado/i)).toBeInTheDocument();
    expect(view.queryByRole('button', { name: /Finalizar torneo con resultados actuales/i })).not.toBeInTheDocument();
    spyLimit.mockRestore();

    // Now inject exact K3,3 R1-R3 history -> completeRoundAndAdvance triggers proven_impossible
    cleanup();
    const makePersistedRound = (cycle: number, pairsIdxs: Array<[number, number]>) => ({
      id: `rnd-ui-k33-${cycle}`,
      roundNumber: cycle,
      phase: 'regular' as const,
      stageName: `Jornada ${cycle}`,
      cycleNumber: cycle,
      turnNumber: 1,
      status: cycle < 3 ? ('completed' as const) : ('recording_results' as const),
      durationSeconds: 1500,
      elapsedBeforeRunMs: 0,
      timerStartedAtUtcMs: null,
      warningFiredAtUtcMs: null,
      expiredFiredAtUtcMs: null,
      matches: pairsIdxs.map(([ia, ib], idx) => ({
        id: `m-ui-k33-${cycle}-${idx + 1}`,
        tableNumber: idx + 1,
        pairA: [...pairs[ia]!.playerIds] as [string, string],
        pairB: [...pairs[ib]!.playerIds] as [string, string],
        pairAId: pairs[ia]!.id,
        pairBId: pairs[ib]!.id,
        status: 'completed' as const,
        pairAScore: 100,
        pairBScore: 70,
        winnerPair: 'A' as const,
        outcome: 'pair_a_win' as const,
        endedBy: 'target_score' as const,
        recordedAt: '2026-12-07T15:00:00.000Z'
      })),
      byes: [] as string[],
      byePairIds: [] as string[],
      eliminatedParticipantIds: [] as string[],
      metrics: played1.rounds[0]!.metrics,
      explanations: [`Jornada ${cycle}`],
      startedAt: '2026-12-07T15:00:00.000Z',
      completedAt: cycle < 3 ? '2026-12-07T15:20:00.000Z' : null
    });

    await repo.save({
      ...started,
      currentRoundNumber: 3,
      rounds: [
        makePersistedRound(1, [[0, 3], [1, 4], [2, 5]]),
        makePersistedRound(2, [[0, 4], [1, 5], [2, 3]]),
        makePersistedRound(3, [[0, 5], [1, 3], [2, 4]])
      ]
    });

    const view2 = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);
    await user.click((await view2.findAllByRole('button', { name: /Continuar torneo/i }))[0]!);
    await user.click(await view2.findByRole('button', { name: /Siguiente ronda/i }));

    // Step 1: Exception banner + explicit primary recovery action appears
    const earlyBtn = await view2.findByRole('button', {
      name: /Finalizar torneo con resultados actuales/i
    });
    expect(earlyBtn).toBeInTheDocument();
    await user.click(earlyBtn);

    // Step 2: Explicit confirmation required before finalizing
    const confirmEarlyBtn = await view2.findByRole('button', {
      name: /Confirmar cierre anticipado/i
    });
    await user.click(confirmEarlyBtn);

    expect(await view2.findByTestId('early-termination-banner')).toBeInTheDocument();
  });
});
