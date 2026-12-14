// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PersistedMatch } from '../../src/application/ports/tournament-repository.js';
import { I18nProvider } from '../../src/i18n/context.js';
import { MatchResultModal } from '../../src/ui/components/MatchResultModal.js';

afterEach(() => {
  cleanup();
});

function buildMatch(overrides?: Partial<PersistedMatch>): PersistedMatch {
  return {
    id: 'm-1',
    tableNumber: 1,
    pairA: ['p1', 'p2'],
    pairB: ['p3', 'p4'],
    status: 'pending',
    pairAScore: null,
    pairBScore: null,
    winnerPair: null,
    outcome: null,
    endedBy: null,
    recordedAt: null,
    ...overrides
  };
}

describe('MatchResultModal score validation & preservation (TDD — P0)', () => {
  it('blocks 90-70 under target_score, keeps entered values intact, shows clear inline error in ES & EN, and allows switching to time_expired', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => true);

    const view = render(
      <I18nProvider initialLocale="es">
        <MatchResultModal
          match={buildMatch()}
          targetScore={100}
          nameOf={(id) => id.toUpperCase()}
          busy={false}
          onClose={() => {}}
          onSubmit={onSubmit}
        />
      </I18nProvider>
    );

    const inputA = view.getByLabelText(/Puntos Pareja A/i) as HTMLInputElement;
    const inputB = view.getByLabelText(/Puntos Pareja B/i) as HTMLInputElement;

    await user.type(inputA, '90');
    await user.type(inputB, '70');

    const alertBox = view.getByRole('alert');
    expect(alertBox).toHaveTextContent(/100/);
    expect(inputA.value).toBe('90');
    expect(inputB.value).toBe('70');

    const submitBtn = view.getByRole('button', { name: /Confirmar resultado/i });
    expect(submitBtn).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();

    // Switch end reason to time_expired -> values remain 90 and 70, now valid and submittable
    await user.selectOptions(view.getByLabelText(/Motivo de cierre/i), 'time_expired');
    expect(inputA.value).toBe('90');
    expect(inputB.value).toBe('70');
    expect(submitBtn).not.toBeDisabled();

    await user.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledWith({
      matchId: 'm-1',
      pairAScore: 90,
      pairBScore: 70,
      endedBy: 'time_expired'
    });
  });

  it('applies identical strict validation when correcting a completed match and translates messages cleanly in English', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => true);

    const completedMatch = buildMatch({
      status: 'completed',
      pairAScore: 105,
      pairBScore: 72,
      winnerPair: 'A',
      outcome: 'pair_a_win',
      endedBy: 'target_score'
    });

    const view = render(
      <I18nProvider initialLocale="en">
        <MatchResultModal
          match={completedMatch}
          targetScore={100}
          nameOf={(id) => id.toUpperCase()}
          busy={false}
          onClose={() => {}}
          onSubmit={onSubmit}
        />
      </I18nProvider>
    );

    const inputA = view.getByLabelText(/Pair A Score/i) as HTMLInputElement;
    const inputB = view.getByLabelText(/Pair B Score/i) as HTMLInputElement;

    await user.clear(inputA);
    await user.type(inputA, '90');
    await user.clear(inputB);
    await user.type(inputB, '70');

    const alertBox = view.getByRole('alert');
    expect(alertBox).toHaveTextContent(/reach or exceed 100/i);
    expect(inputA.value).toBe('90');
    expect(inputB.value).toBe('70');

    const saveBtn = view.getByRole('button', { name: /Save correction/i });
    expect(saveBtn).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();

    // Fix Pair A score to 100 and enter reason -> valid
    await user.clear(inputA);
    await user.type(inputA, '100');
    await user.type(view.getByLabelText(/Correction reason/i), 'Scorecard fix');
    expect(saveBtn).not.toBeDisabled();
    await user.click(saveBtn);

    expect(onSubmit).toHaveBeenCalledWith({
      matchId: 'm-1',
      pairAScore: 100,
      pairBScore: 70,
      endedBy: 'target_score',
      reason: 'Scorecard fix'
    });
  });

  it('does not clear typed scores if an application-level submission returns false', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => false);

    const view = render(
      <I18nProvider initialLocale="es">
        <MatchResultModal
          match={buildMatch()}
          targetScore={100}
          nameOf={(id) => id.toUpperCase()}
          busy={false}
          onClose={() => {}}
          onSubmit={onSubmit}
        />
      </I18nProvider>
    );

    const inputA = view.getByLabelText(/Puntos Pareja A/i) as HTMLInputElement;
    const inputB = view.getByLabelText(/Puntos Pareja B/i) as HTMLInputElement;
    await user.type(inputA, '102');
    await user.type(inputB, '80');

    await user.click(view.getByRole('button', { name: /Confirmar resultado/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(view.getByRole('alert').textContent).toMatch(/no se guardó/i);
    expect(inputA.value).toBe('102');
    expect(inputB.value).toBe('80');
  });
});
