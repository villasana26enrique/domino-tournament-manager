// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TournamentService } from '../../src/application/tournament-service.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import { App } from '../../src/ui/App.js';

const { trackKeyEvent } = vi.hoisted(() => ({ trackKeyEvent: vi.fn() }));

vi.mock('../../src/infrastructure/analytics.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/infrastructure/analytics.js')>();
  const controller = {
    ...actual.createAnalyticsController({ measurementId: null }),
    trackKeyEvent
  };
  return {
    ...actual,
    getAnalyticsController: () => controller,
    initAnalytics: () => controller
  };
});

function createTestService(): TournamentService {
  let seq = 1;
  let nowMs = 1_700_000_000_000;
  return new TournamentService({
    repository: new InMemoryTournamentRepository(),
    generateId: (prefix) => `${prefix}-${seq++}`,
    nowIso: () => new Date(nowMs).toISOString(),
    nowUtcMs: () => {
      nowMs += 1000;
      return nowMs;
    }
  });
}

beforeEach(() => {
  trackKeyEvent.mockClear();
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
});

describe('App fires GA4 key events at funnel milestones (TDD — SEO & conversion tracking)', () => {
  it('tracks tournament_created, tournament_started, tournament_completed and pdf_exported without names', async () => {
    const user = userEvent.setup();
    const service = createTestService();
    const view = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);

    // Create
    await user.type(await view.findByLabelText(/Nombre del torneo/i), 'Copa El Cafetal');
    await user.click(view.getByRole('button', { name: /Crear torneo/i }));
    expect(await view.findByRole('heading', { name: /Participantes/i })).toBeInTheDocument();
    expect(trackKeyEvent).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'tournament_created', modality: 'individual_rotating_pairs' })
    );

    // Register 6 players and start
    await user.click(view.getByRole('button', { name: /^Pegar lista$/i }));
    await user.type(
      view.getByLabelText(/Pegar lista de jugadores/i),
      ['Carlos', 'María', 'José', 'Ana', 'Luis', 'Carmen'].join('\n')
    );
    await user.click(view.getByRole('button', { name: /Agregar lista/i }));
    expect(await view.findByText('Carmen')).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: /Continuar/i }));
    await user.click(await view.findByRole('button', { name: /Comenzar torneo/i }));
    expect(await view.findByText(/Torneo iniciado/i)).toBeInTheDocument();
    expect(trackKeyEvent).toHaveBeenCalledWith({
      name: 'tournament_started',
      modality: 'individual_rotating_pairs',
      playerCount: 6
    });

    // Play to the end
    await user.click(view.getByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));
    await user.click(await view.findByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Siguiente ronda/i }));
    await user.click(await view.findByRole('button', { name: /Simular resultados/i }));
    await user.click(await view.findByRole('button', { name: /Finalizar torneo/i }));
    expect((await view.findAllByText(/Torneo finalizado/i)).length).toBeGreaterThan(0);
    expect(trackKeyEvent).toHaveBeenCalledWith({
      name: 'tournament_completed',
      modality: 'individual_rotating_pairs',
      roundsPlayed: 3
    });
    expect(
      trackKeyEvent.mock.calls.filter(([event]) => event.name === 'tournament_completed')
    ).toHaveLength(1);

    // Export final report
    await user.click(view.getByRole('button', { name: /Descargar reporte PDF/i }));
    expect(trackKeyEvent).toHaveBeenCalledWith({ name: 'pdf_exported', pdfType: 'final_report' });

    const serialized = JSON.stringify(trackKeyEvent.mock.calls);
    for (const privateText of ['Cafetal', 'Carlos', 'María', 'Carmen']) {
      expect(serialized).not.toContain(privateText);
    }
  });
});
