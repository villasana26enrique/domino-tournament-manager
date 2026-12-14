// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { TournamentService } from '../../src/application/tournament-service.js';
import { InMemoryTournamentRepository } from '../../src/infrastructure/in-memory-tournament-repository.js';
import { App } from '../../src/ui/App.js';

afterEach(() => {
  cleanup();
});

function createTestService(): TournamentService {
  let seq = 1;
  return new TournamentService({
    repository: new InMemoryTournamentRepository(),
    generateId: (prefix) => `${prefix}-${seq++}`,
    nowIso: () => '2026-11-27T12:30:00.000Z'
  });
}

describe('Fase 2 UI Flow (TDD — Inicio, Registro, Previsualización y Modalidades)', () => {
  it('completes the full creation -> registration (15 vs 16) -> preview -> confirmation flow', async () => {
    const user = userEvent.setup();
    const service = createTestService();

    const view = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);

    // 1. Inicio screen -> create tournament
    expect(await view.findByText('Domino Tournament Manager')).toBeInTheDocument();
    const nameInput = view.getByLabelText(/Nombre del torneo/i);
    await user.type(nameInput, 'Copa El Cafetal');
    await user.click(view.getByRole('button', { name: /Crear torneo/i }));

    // 2. Registro de participantes -> bulk add 15 players
    expect(await view.findByRole('heading', { name: /Participantes/i })).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: /^Pegar lista$/i }));
    const bulkTextarea = view.getByLabelText(/Pegar lista de jugadores/i);
    const fifteenPlayers = Array.from({ length: 15 }, (_, i) => `Vecino ${i + 1}`).join('\n');
    await user.type(bulkTextarea, fifteenPlayers);
    await user.click(view.getByRole('button', { name: /Agregar lista/i }));

    expect(await view.findByText('Vecino 15')).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: /Continuar/i }));

    // 3. Mesas iniciales with 15 players -> Método suizo & Clasificatoria available (no Por rondas)
    expect(await view.findByRole('heading', { name: /Mesas iniciales/i })).toBeInTheDocument();
    expect(view.queryByRole('button', { name: /Por rondas/i })).not.toBeInTheDocument();
    const swissOption15 = view.getByRole('button', { name: /Método suizo/i });
    expect(swissOption15).toBeEnabled();
    await user.click(view.getByRole('button', { name: /Clasificatoria/i }));
    expect(view.getAllByText(/Clasificatoria 1/i).length).toBeGreaterThan(0);
    await user.click(view.getByText(/Reglamento oficial/i));
    expect(view.getByText(/sin muerte súbita/i)).toBeInTheDocument();

    // 4. Return to registration, add player #16 -> select Método suizo (0 byes)
    await user.click(view.getByRole('button', { name: /Editar jugadores/i }));
    const singleInput = await view.findByLabelText(/Nombre del jugador/i);
    await user.type(singleInput, 'Vecino 16');
    await user.click(view.getByRole('button', { name: /^Agregar$/i }));
    expect(await view.findByText('Vecino 16')).toBeInTheDocument();

    await user.click(view.getByRole('button', { name: /Continuar/i }));
    const swissOption16 = await view.findByRole('button', { name: /Método suizo/i });
    expect(swissOption16).toBeEnabled();
    await user.click(swissOption16);

    // 5. Confirm and start tournament
    await user.click(view.getByRole('button', { name: /Comenzar torneo/i }));
    expect(await view.findByText(/Torneo iniciado/i)).toBeInTheDocument();
    expect(view.getByText(/Mesa 4/i)).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: /Reglamento y auditoría/i }));
    expect(view.getByText(/Reglamento oficial congelado/i)).toBeInTheDocument();
  });

  it('displays implemented vs planned modalities in the Modalidades y reglamentos screen', async () => {
    const user = userEvent.setup();
    const service = createTestService();

    const view = render(<App service={service} runtimeLabel="Entorno de pruebas" initialLocale="es" />);

    const navButton = (await view.findAllByRole('button', { name: /Modalidades y reglamentos/i }))[0]!;
    await user.click(navButton);
    expect(await view.findByText(/Disponible ahora/i)).toBeInTheDocument();
    expect(view.getByRole('heading', { name: /Por parejas fijas — Todos contra todos/i })).toBeInTheDocument();
    expect(view.getAllByText(/Próximamente/i).length).toBeGreaterThan(0);
  });
});
