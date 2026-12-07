// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  bucketPlayerCount,
  createAnalyticsController,
  type AnalyticsKeyEvent
} from '../../src/infrastructure/analytics.js';

function readEvents(): Array<[string, string, Record<string, unknown>]> {
  const raw = (window as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [];
  return raw
    .map((entry) => Array.from(entry))
    .filter((args) => args[0] === 'event') as Array<[string, string, Record<string, unknown>]>;
}

describe('GA4 key events for SEO / product funnel (TDD — consent-gated, no private data)', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');
    delete (window as { dataLayer?: unknown[] }).dataLayer;
    delete (window as { gtag?: unknown }).gtag;
    delete (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__'];
  });

  it('buckets player counts so exact sizes are never sent', () => {
    expect(bucketPlayerCount(0)).toBe('0-8');
    expect(bucketPlayerCount(6)).toBe('0-8');
    expect(bucketPlayerCount(8)).toBe('0-8');
    expect(bucketPlayerCount(9)).toBe('9-16');
    expect(bucketPlayerCount(16)).toBe('9-16');
    expect(bucketPlayerCount(17)).toBe('17-32');
    expect(bucketPlayerCount(32)).toBe('17-32');
    expect(bucketPlayerCount(33)).toBe('33+');
    expect(bucketPlayerCount(Number.NaN)).toBe('0-8');
  });

  it('sends nothing before consent, after decline, or without a valid measurement id', () => {
    const event: AnalyticsKeyEvent = {
      name: 'tournament_created',
      modality: 'individual_rotating_pairs',
      pairFormationMode: 'manual'
    };

    const unset = createAnalyticsController({ measurementId: 'G-TEST123456' });
    unset.trackKeyEvent(event);
    expect((window as { dataLayer?: unknown[] }).dataLayer).toBeUndefined();

    unset.setConsent('denied');
    unset.trackKeyEvent(event);
    expect((window as { dataLayer?: unknown[] }).dataLayer).toBeUndefined();

    window.localStorage.clear();
    const invalid = createAnalyticsController({ measurementId: 'G-XXXXXXXXXX' });
    invalid.setConsent('granted');
    invalid.trackKeyEvent(event);
    expect(document.querySelectorAll('script[data-ga-measurement-id]')).toHaveLength(0);
  });

  it('never sends key events inside the Tauri desktop runtime', () => {
    (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__'] = {};
    const ctrl = createAnalyticsController({ measurementId: 'G-TEST123456', isTauri: true });
    ctrl.setConsent('granted');
    ctrl.trackKeyEvent({ name: 'pdf_exported', pdfType: 'rules' });
    expect(readEvents()).toHaveLength(0);
  });

  it('sends the four key events with only whitelisted, non-identifying params after consent', () => {
    const ctrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    ctrl.setConsent('granted');

    ctrl.trackKeyEvent({
      name: 'tournament_created',
      modality: 'fixed_pairs',
      pairFormationMode: 'random_draw'
    });
    ctrl.trackKeyEvent({
      name: 'tournament_started',
      modality: 'individual_rotating_pairs',
      playerCount: 16
    });
    ctrl.trackKeyEvent({
      name: 'tournament_completed',
      modality: 'individual_rotating_pairs',
      roundsPlayed: 3
    });
    ctrl.trackKeyEvent({ name: 'pdf_exported', pdfType: 'final_report' });

    const events = readEvents();
    const byName = new Map(events.map(([, name, params]) => [name, params]));

    expect(byName.get('tournament_created')).toEqual({
      send_to: 'G-TEST123456',
      modality: 'fixed_pairs',
      pair_formation_mode: 'random_draw',
      page_path: '/',
      page_location: `${window.location.origin}/`,
      page_referrer: ''
    });
    expect(byName.get('tournament_started')).toEqual({
      send_to: 'G-TEST123456',
      modality: 'individual_rotating_pairs',
      player_count_bucket: '9-16',
      page_path: '/',
      page_location: `${window.location.origin}/`,
      page_referrer: ''
    });
    expect(byName.get('tournament_completed')).toEqual({
      send_to: 'G-TEST123456',
      modality: 'individual_rotating_pairs',
      rounds_played: 3,
      page_path: '/',
      page_location: `${window.location.origin}/`,
      page_referrer: ''
    });
    expect(byName.get('pdf_exported')).toEqual({
      send_to: 'G-TEST123456',
      pdf_type: 'final_report',
      page_path: '/',
      page_location: `${window.location.origin}/`,
      page_referrer: ''
    });
  });

  it('omits pair_formation_mode on individual tournaments and strips query/hash from page fields', () => {
    window.history.replaceState({}, '', '/app/?demo=1&player=SecretName#section');
    const ctrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    ctrl.setConsent('granted');

    ctrl.trackKeyEvent({
      name: 'tournament_created',
      modality: 'individual_rotating_pairs',
      pairFormationMode: 'manual'
    });

    const events = readEvents();
    expect(events).toHaveLength(1);
    expect(events[0]![2]).toEqual({
      send_to: 'G-TEST123456',
      modality: 'individual_rotating_pairs',
      page_path: '/app/',
      page_location: `${window.location.origin}/app/`,
      page_referrer: ''
    });
    expect(events[0]![2]).not.toHaveProperty('pair_formation_mode');

    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain('SecretName');
    expect(serialized).not.toContain('demo=1');
  });

  it('drops unexpected values and extra fields so private data cannot leak', () => {
    const ctrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    ctrl.setConsent('granted');

    ctrl.trackKeyEvent({
      name: 'tournament_created',
      modality: 'Copa Privada de Juan' as never,
      pairFormationMode: 'manual',
      tournamentName: 'Copa Privada de Juan'
    } as unknown as AnalyticsKeyEvent);
    ctrl.trackKeyEvent({ name: 'pdf_exported', pdfType: 'secret' as never });
    ctrl.trackKeyEvent({ name: 'player_email_leak' } as unknown as AnalyticsKeyEvent);
    ctrl.trackKeyEvent({
      name: 'tournament_completed',
      modality: 'fixed_pairs',
      roundsPlayed: -4.7
    });

    const serialized = JSON.stringify(readEvents());
    expect(serialized).not.toContain('Juan');
    expect(serialized).not.toContain('secret');
    expect(serialized).not.toContain('player_email_leak');

    const names = readEvents().map(([, name]) => name);
    expect(names).toEqual(['tournament_created', 'tournament_completed']);
    const created = readEvents()[0]![2];
    expect(created).not.toHaveProperty('modality');
    expect(created).not.toHaveProperty('tournamentName');
    expect(readEvents()[1]![2]).toMatchObject({ rounds_played: 0 });
  });

  it('never throws when gtag itself fails', () => {
    const ctrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    ctrl.setConsent('granted');
    (window as unknown as { gtag: () => void }).gtag = () => {
      throw new Error('blocked');
    };
    expect(() => ctrl.trackKeyEvent({ name: 'pdf_exported', pdfType: 'rules' })).not.toThrow();
  });
});
