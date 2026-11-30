// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  ANALYTICS_CONSENT_STORAGE_KEY,
  createAnalyticsController,
  isValidGaMeasurementId,
  sanitizePagePath
} from '../../src/infrastructure/analytics.js';

describe('Privacy-First Google Analytics 4 Module (TDD — P2 §8)', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    window.localStorage.clear();
    delete (window as { dataLayer?: unknown[] }).dataLayer;
    delete (window as { gtag?: unknown }).gtag;
    delete (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__'];
  });

  it('validates GA4 measurement IDs and disables analytics when missing, empty, invalid, or placeholder', () => {
    expect(isValidGaMeasurementId(undefined)).toBe(false);
    expect(isValidGaMeasurementId('')).toBe(false);
    expect(isValidGaMeasurementId('   ')).toBe(false);
    expect(isValidGaMeasurementId('G-XXXXXXXXXX')).toBe(false);
    expect(isValidGaMeasurementId('G-0000000000')).toBe(false);
    expect(isValidGaMeasurementId('UA-123456-1')).toBe(false);
    expect(isValidGaMeasurementId('G-ABC123DEF9')).toBe(true);

    for (const badId of [null, '', 'G-XXXXXXXXXX', 'invalid']) {
      window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, 'granted');
      const ctrl = createAnalyticsController({ measurementId: badId });
      expect(ctrl.isConfigured()).toBe(false);
      expect(ctrl.isActive()).toBe(false);
      ctrl.trackPageView('/', 'Landing');
      ctrl.trackCreateTournamentCtaClick({ language: 'es', ctaLocation: 'hero' });
      expect(document.querySelectorAll('script[data-ga-measurement-id]')).toHaveLength(0);
    }
  });

  it('never loads GA4 script or sends events before opt-in consent or when declined', () => {
    const ctrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    expect(ctrl.isConfigured()).toBe(true);
    expect(ctrl.getConsent()).toBe('unset');
    expect(ctrl.isActive()).toBe(false);

    ctrl.trackPageView('/?view=landing&name=SecretTournament', 'Landing');
    ctrl.trackCreateTournamentCtaClick({ language: 'es', ctaLocation: 'hero' });
    expect(document.querySelectorAll('script[data-ga-measurement-id]')).toHaveLength(0);
    expect((window as { dataLayer?: unknown[] }).dataLayer).toBeUndefined();

    // Explicitly decline -> stays off and persists choice
    ctrl.setConsent('denied');
    expect(ctrl.getConsent()).toBe('denied');
    expect(ctrl.isActive()).toBe(false);
    ctrl.trackPageView('/app/?lang=es', 'App');
    expect(document.querySelectorAll('script[data-ga-measurement-id]')).toHaveLength(0);
    expect(
      (window as unknown as Record<string, boolean>)['ga-disable-G-TEST123456']
    ).toBe(true);
  });

  it('activates cleanly upon consent with privacy flags, sanitizes URLs, deduplicates events, and supports ES & EN CTAs without private fields', () => {
    const ctrl = createAnalyticsController({ measurementId: 'g-test987654' });
    ctrl.setConsent('granted');

    expect(ctrl.isActive()).toBe(true);
    const scripts = document.querySelectorAll('script[data-ga-measurement-id]');
    expect(scripts).toHaveLength(1);
    expect(scripts[0]!.getAttribute('src')).toBe(
      'https://www.googletagmanager.com/gtag/js?id=G-TEST987654'
    );

    // Strip query parameters and duplicates on repeated trackPageView calls
    ctrl.trackPageView('/app/?token=secret&tournament=CopaPrivada', 'Domino Tournament Manager App');
    ctrl.trackPageView('/app/?lang=es', 'Domino Tournament Manager App');

    expect(sanitizePagePath('/app/?lang=es&player=Juan#top')).toBe('/app/');

    // Track CTAs in ES and EN cleanly with non-sensitive fields only
    ctrl.trackCreateTournamentCtaClick({ language: 'es', ctaLocation: 'hero' });
    // Duplicate same-tick CTA click is deduplicated
    ctrl.trackCreateTournamentCtaClick({ language: 'es', ctaLocation: 'hero' });
    ctrl.trackCreateTournamentCtaClick({ language: 'en', ctaLocation: 'bottom_cta' });

    const rawDataLayer = (window as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [];
    expect(rawDataLayer.length).toBeGreaterThan(0);
    for (const entry of rawDataLayer) {
      expect(
        Object.prototype.toString.call(entry),
        'gtag.js ignores plain arrays and requires native Arguments objects in dataLayer'
      ).toBe('[object Arguments]');
    }

    const dataLayer = rawDataLayer.map((entry) => Array.from(entry));
    const serialized = JSON.stringify(dataLayer);
    expect(serialized).not.toContain('Secret');
    expect(serialized).not.toContain('CopaPrivada');
    expect(serialized).not.toContain('Juan');

    const configCall = dataLayer.find((args) => args[0] === 'config');
    expect(configCall).toBeDefined();
    expect(configCall![2]).toMatchObject({
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      send_page_view: false,
      anonymize_ip: true
    });

    const pageViews = dataLayer.filter(
      (args) => args[0] === 'event' && args[1] === 'page_view'
    );
    expect(pageViews).toHaveLength(1);
    expect(pageViews[0]![2]).toMatchObject({
      page_path: '/app/',
      page_title: 'Domino Tournament Manager App'
    });

    const ctaEvents = dataLayer.filter(
      (args) => args[0] === 'event' && args[1] === 'create_tournament_cta_click'
    );
    expect(ctaEvents).toHaveLength(2);
    expect(ctaEvents[0]![2]).toEqual({
      language: 'es',
      cta_location: 'hero',
      transport_type: 'beacon'
    });
    expect(ctaEvents[1]![2]).toEqual({
      language: 'en',
      cta_location: 'bottom_cta',
      transport_type: 'beacon'
    });
  });

  it('never loads scripts or records events inside Tauri desktop runtime', () => {
    window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, 'granted');
    (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__'] = {};

    const ctrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    expect(ctrl.isConfigured()).toBe(false);
    expect(ctrl.isActive()).toBe(false);

    ctrl.trackPageView('/app/', 'Domino Tournament Manager App');
    ctrl.trackCreateTournamentCtaClick({ language: 'es', ctaLocation: 'hero' });
    expect(document.querySelectorAll('script[data-ga-measurement-id]')).toHaveLength(0);
    expect((window as { dataLayer?: unknown[] }).dataLayer).toBeUndefined();
  });

  it('stays completely silent when script loading fails or storage is unavailable (ad-blockers / offline)', () => {
    const brokenStorage: Storage = {
      length: 0,
      clear: () => {},
      key: () => null,
      removeItem: () => {},
      getItem: () => {
        throw new Error('Blocked');
      },
      setItem: () => {
        throw new Error('Blocked');
      }
    };

    const brokenDoc = {
      head: {
        appendChild: () => {
          throw new Error('CSP / blocker failure');
        }
      },
      querySelector: () => null,
      createElement: () => ({ setAttribute: () => {} })
    } as unknown as Document;

    const ctrl = createAnalyticsController({
      measurementId: 'G-TEST123456',
      storage: brokenStorage,
      doc: brokenDoc
    });

    expect(() => ctrl.setConsent('granted')).not.toThrow();
    expect(() => ctrl.trackPageView('/', 'Landing')).not.toThrow();
    expect(() =>
      ctrl.trackCreateTournamentCtaClick({ language: 'es', ctaLocation: 'hero' })
    ).not.toThrow();
  });
});
