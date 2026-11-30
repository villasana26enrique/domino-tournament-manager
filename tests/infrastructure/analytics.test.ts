// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANALYTICS_CONSENT_STORAGE_KEY,
  ANALYTICS_PENDING_CTA_STORAGE_KEY,
  buildSanitizedPageLocation,
  createAnalyticsController,
  isValidGaMeasurementId,
  PENDING_CTA_MAX_AGE_MS,
  sanitizePagePath,
  sanitizePageReferrer
} from '../../src/infrastructure/analytics.js';

describe('Privacy-First Google Analytics 4 Module (TDD — P2 §8)', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');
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

    const setIndex = dataLayer.findIndex((args) => args[0] === 'set');
    const jsIndex = dataLayer.findIndex((args) => args[0] === 'js');
    expect(setIndex).toBeGreaterThanOrEqual(0);
    expect(jsIndex).toBeGreaterThan(setIndex);

    const setCall = dataLayer[setIndex]!;
    expect(setCall[1]).toMatchObject({
      page_path: '/',
      page_referrer: ''
    });

    const configCall = dataLayer.find((args) => args[0] === 'config');
    expect(configCall).toBeDefined();
    expect(configCall![2]).toMatchObject({
      page_path: '/',
      page_referrer: '',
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
      send_to: 'G-TEST987654',
      page_path: '/app/',
      page_referrer: '',
      page_title: 'Domino Tournament Manager App'
    });

    const ctaEvents = dataLayer.filter(
      (args) => args[0] === 'event' && args[1] === 'create_tournament_cta_click'
    );
    expect(ctaEvents).toHaveLength(2);
    expect(ctaEvents[0]![2]).toMatchObject({
      send_to: 'G-TEST987654',
      language: 'es',
      cta_language: 'es',
      cta_location: 'hero',
      page_path: '/',
      page_referrer: '',
      transport_type: 'beacon'
    });
    expect(ctaEvents[1]![2]).toMatchObject({
      send_to: 'G-TEST987654',
      language: 'en',
      cta_language: 'en',
      cta_location: 'bottom_cta',
      page_path: '/',
      page_referrer: '',
      transport_type: 'beacon'
    });
  });

  it('strips query parameters and fragments from page_location and page_referrer across set, config, page_view, and CTA events', () => {
    window.history.replaceState({}, '', '/app/?qa_marker=QA_Astra_sintetico&lang=es#top');

    const { pagePath, pageLocation } = buildSanitizedPageLocation(window);
    expect(pagePath).toBe('/app/');
    expect(pageLocation).toBe(`${window.location.origin}/app/`);

    expect(
      sanitizePageReferrer('https://villasana26enrique.github.io/domino-tournament-manager/?qa_marker=1#hero')
    ).toBe('https://villasana26enrique.github.io/domino-tournament-manager/');
    expect(sanitizePageReferrer('javascript:alert(1)')).toBeUndefined();

    const ctrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    ctrl.setConsent('granted');
    ctrl.trackPageView(window.location.pathname, 'Domino Tournament Manager App');
    ctrl.trackCreateTournamentCtaClick({ language: 'es', ctaLocation: 'hero' });

    const dataLayer = ((window as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []).map((entry) =>
      Array.from(entry)
    );
    const serialized = JSON.stringify(dataLayer);
    expect(serialized).not.toContain('qa_marker');
    expect(serialized).not.toContain('QA_Astra_sintetico');
    expect(serialized).not.toContain('#top');

    const expectedCleanLocation = `${window.location.origin}/app/`;
    const setIndex = dataLayer.findIndex((args) => args[0] === 'set');
    const jsIndex = dataLayer.findIndex((args) => args[0] === 'js');
    expect(setIndex).toBeGreaterThanOrEqual(0);
    expect(jsIndex).toBeGreaterThan(setIndex);

    expect(dataLayer[setIndex]![1]).toMatchObject({
      page_path: '/app/',
      page_location: expectedCleanLocation,
      page_referrer: ''
    });

    const configCall = dataLayer.find((args) => args[0] === 'config');
    expect(configCall![2]).toMatchObject({
      page_path: '/app/',
      page_location: expectedCleanLocation,
      page_referrer: ''
    });

    const pageViewCall = dataLayer.find(
      (args) => args[0] === 'event' && args[1] === 'page_view'
    );
    expect(pageViewCall![2]).toMatchObject({
      page_path: '/app/',
      page_location: expectedCleanLocation,
      page_referrer: ''
    });

    const ctaCall = dataLayer.find(
      (args) => args[0] === 'event' && args[1] === 'create_tournament_cta_click'
    );
    expect(ctaCall![2]).toMatchObject({
      page_path: '/app/',
      page_location: expectedCleanLocation,
      page_referrer: ''
    });
  });

  it('queues sanitized ES & EN CTA clicks across same-origin navigation, consumes once on /app/, and ignores expired or inactive entries', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T22:00:00Z'));

    // Unconsented click must never queue anything
    const unconsentedCtrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    expect(
      unconsentedCtrl.queueCreateTournamentCtaClick({ language: 'es', ctaLocation: 'hero' })
    ).toBe(false);
    expect(window.sessionStorage.getItem(ANALYTICS_PENDING_CTA_STORAGE_KEY)).toBeNull();

    // Grant consent on ES landing with sensitive query params -> queued payload must strip them
    window.history.replaceState({}, '', '/?view=landing&qa_marker=QA_Astra_sintetico#cta');
    const landingCtrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    landingCtrl.setConsent('granted');
    expect(
      landingCtrl.queueCreateTournamentCtaClick({ language: 'es', ctaLocation: 'hero' })
    ).toBe(true);

    const rawQueued = window.sessionStorage.getItem(ANALYTICS_PENDING_CTA_STORAGE_KEY);
    expect(rawQueued).not.toBeNull();
    expect(rawQueued).not.toContain('qa_marker');
    expect(rawQueued).not.toContain('view=landing');
    expect(rawQueued).not.toContain('#cta');

    // Simulate landing in /app/?lang=es -> flushes once and clears storage
    window.history.replaceState({}, '', '/app/?lang=es&qa_marker=QA_Astra_sintetico');
    const appCtrl = createAnalyticsController({ measurementId: 'G-TEST123456' });
    expect(appCtrl.flushPendingCreateTournamentCtaClick()).toBe(true);
    expect(window.sessionStorage.getItem(ANALYTICS_PENDING_CTA_STORAGE_KEY)).toBeNull();
    expect(appCtrl.flushPendingCreateTournamentCtaClick()).toBe(false);

    const dataLayer = ((window as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []).map((entry) =>
      Array.from(entry)
    );
    const ctaCall = dataLayer.find(
      (args) => args[0] === 'event' && args[1] === 'create_tournament_cta_click'
    );
    expect(ctaCall).toBeDefined();
    expect(ctaCall![2]).toMatchObject({
      send_to: 'G-TEST123456',
      language: 'es',
      cta_language: 'es',
      cta_location: 'hero',
      page_path: '/',
      page_location: `${window.location.origin}/`,
      page_referrer: ''
    });

    // Expired or malformed handoff entries are discarded without sending events
    landingCtrl.queueCreateTournamentCtaClick({ language: 'en', ctaLocation: 'bottom_cta' });
    vi.advanceTimersByTime(PENDING_CTA_MAX_AGE_MS + 1000);
    expect(appCtrl.flushPendingCreateTournamentCtaClick()).toBe(false);
    expect(window.sessionStorage.getItem(ANALYTICS_PENDING_CTA_STORAGE_KEY)).toBeNull();

    window.sessionStorage.setItem(ANALYTICS_PENDING_CTA_STORAGE_KEY, '{bad-json');
    expect(appCtrl.flushPendingCreateTournamentCtaClick()).toBe(false);
    expect(window.sessionStorage.getItem(ANALYTICS_PENDING_CTA_STORAGE_KEY)).toBeNull();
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
