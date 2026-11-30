import { describe, expect, it } from 'vitest';
import { DEFAULT_TOURNAMENT_CONFIG } from '../../src/core/domain/types.js';
import {
  computeTimerSnapshot,
  createInitialTimerState,
  formatRemainingMMSS,
  markExpiredFired,
  markWarningFired,
  pauseRoundTimer,
  startOrResumeRoundTimer
} from '../../src/core/timer/round-timer.js';

describe('RoundTimer (TDD — Wall-clock persistent timer & crash/sleep recovery)', () => {
  const MIN = 60_000;
  const T0 = 1_700_000_000_000;

  it('defaults pre-end warning to 2 minutes (120 seconds) for new tournaments', () => {
    expect(DEFAULT_TOURNAMENT_CONFIG.roundDurationSeconds).toBe(1500);
    expect(DEFAULT_TOURNAMENT_CONFIG.warningBeforeEndSeconds).toBe(120);
  });

  it('initializes a pending 25-minute timer with zero elapsed and formats 25:00', () => {
    const state = createInitialTimerState(1500, DEFAULT_TOURNAMENT_CONFIG.warningBeforeEndSeconds);
    const snap = computeTimerSnapshot(state, T0);

    expect(snap.elapsedMs).toBe(0);
    expect(snap.remainingMs).toBe(25 * MIN);
    expect(snap.formatted).toBe('25:00');
    expect(snap.shouldFireWarning).toBe(false);
    expect(snap.shouldFireExpired).toBe(false);
    expect(snap.isExpired).toBe(false);
    expect(snap.clockMovedBackwards).toBe(false);
  });

  it('tracks elapsed time across multiple pause and resume cycles without drift', () => {
    let state = createInitialTimerState(1500, 300);
    state = startOrResumeRoundTimer(state, T0);

    // Run for 10 minutes, then pause
    state = pauseRoundTimer(state, T0 + 10 * MIN);
    expect(state.elapsedBeforeRunMs).toBe(10 * MIN);
    expect(state.timerStartedAtUtcMs).toBeNull();

    // Wait 7 minutes while paused -> remaining MUST NOT change
    const duringPause = computeTimerSnapshot(state, T0 + 17 * MIN);
    expect(duringPause.remainingMs).toBe(15 * MIN);
    expect(duringPause.formatted).toBe('15:00');

    // Resume at T0 + 17m and inspect 4 minutes later (total elapsed = 14m, remaining = 11m)
    state = startOrResumeRoundTimer(state, T0 + 17 * MIN);
    const afterResume = computeTimerSnapshot(state, T0 + 21 * MIN);
    expect(afterResume.elapsedMs).toBe(14 * MIN);
    expect(afterResume.remainingMs).toBe(11 * MIN);
    expect(afterResume.formatted).toBe('11:00');
  });

  it('recovers after crash/sleep at 23.5 min (1.5 min left) and fires 2-min warning exactly once without triggering early at 22 min', () => {
    let state = createInitialTimerState(1500, 120);
    state = startOrResumeRoundTimer(state, T0);

    // At 22 min (3 min left), 2-min warning MUST NOT fire yet
    const snapEarly = computeTimerSnapshot(state, T0 + 22 * MIN);
    expect(snapEarly.remainingMs).toBe(3 * MIN);
    expect(snapEarly.shouldFireWarning).toBe(false);

    // Reopened at 23.5 min -> 1.5 min left <= 2 min warning
    const snap1 = computeTimerSnapshot(state, T0 + 23.5 * MIN);
    expect(snap1.remainingMs).toBe(1.5 * MIN);
    expect(snap1.formatted).toBe('01:30');
    expect(snap1.shouldFireWarning).toBe(true);
    expect(snap1.shouldFireExpired).toBe(false);

    // Persist warning fired flag -> never fires a duplicate warning
    state = markWarningFired(state, T0 + 23.5 * MIN);
    const snap2 = computeTimerSnapshot(state, T0 + 24 * MIN);
    expect(snap2.shouldFireWarning).toBe(false);
    expect(snap2.shouldFireExpired).toBe(false);
  });

  it('preserves explicit warning thresholds (e.g., 300s) for existing saved tournaments', () => {
    let legacyState = createInitialTimerState(1500, 300);
    legacyState = startOrResumeRoundTimer(legacyState, T0);
    const snapLegacy = computeTimerSnapshot(legacyState, T0 + 22 * MIN);
    expect(snapLegacy.isWarningZone).toBe(true);
    expect(snapLegacy.shouldFireWarning).toBe(true);
  });

  it('recovers after crash/sleep past expiration (28 min) firing ONLY final alarm, never stale 2-min warning', () => {
    let state = createInitialTimerState(1500, 120);
    state = startOrResumeRoundTimer(state, T0);

    // Reopen at 28 min -> expired 3 min ago
    const snap = computeTimerSnapshot(state, T0 + 28 * MIN);
    expect(snap.remainingMs).toBe(0);
    expect(snap.formatted).toBe('00:00');
    expect(snap.isExpired).toBe(true);
    expect(snap.shouldFireExpired).toBe(true);
    expect(snap.shouldFireWarning).toBe(false); // Never fire stale pre-end warning after expiry

    // Persist expired flag -> never fires duplicate final alarm
    state = markExpiredFired(state, T0 + 28 * MIN);
    const snapAfter = computeTimerSnapshot(state, T0 + 30 * MIN);
    expect(snapAfter.shouldFireExpired).toBe(false);
    expect(snapAfter.shouldFireWarning).toBe(false);
  });

  it('handles backward system clock jump safely without producing negative elapsed time', () => {
    let state = createInitialTimerState(1500, 300);
    state = startOrResumeRoundTimer(state, T0);

    const snap = computeTimerSnapshot(state, T0 - 5 * MIN);
    expect(snap.elapsedMs).toBe(0);
    expect(snap.remainingMs).toBe(25 * MIN);
    expect(snap.clockMovedBackwards).toBe(true);
  });

  it('rounds remaining display up to next full second cleanly', () => {
    expect(formatRemainingMMSS(0)).toBe('00:00');
    expect(formatRemainingMMSS(100)).toBe('00:01');
    expect(formatRemainingMMSS(59_001)).toBe('01:00');
    expect(formatRemainingMMSS(1_500_000)).toBe('25:00');
  });
});
