import { isTauriRuntime } from './runtime-repository.js';

export const ANALYTICS_CONSENT_STORAGE_KEY = 'domino_tm_analytics_consent_v1';

export type AnalyticsConsentStatus = 'granted' | 'denied' | 'unset';
export type AnalyticsLanguage = 'es' | 'en';
export type CreateTournamentCtaLocation = 'hero' | 'bottom_cta' | 'guide_cta';

type GtagCommand = 'js' | 'config' | 'event';

type GtagFn = (
  command: GtagCommand,
  target: string | Date,
  params?: Record<string, unknown>
) => void;

interface AnalyticsWindow extends Window {
  dataLayer?: unknown[];
  gtag?: GtagFn | undefined;
  [disableKey: `ga-disable-${string}`]: boolean | undefined;
}

const VALID_GA4_ID_PATTERN = /^G-[A-Z0-9]{6,15}$/i;
const PLACEHOLDER_IDS = new Set(['G-XXXXXXXXXX', 'G-0000000000', 'G-YYYYYYYYYY']);

export function isValidGaMeasurementId(id: string | undefined | null): id is string {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (!trimmed) return false;
  if (PLACEHOLDER_IDS.has(trimmed.toUpperCase())) return false;
  return VALID_GA4_ID_PATTERN.test(trimmed);
}

export function resolveConfiguredGaMeasurementId(envId?: string): string | null {
  const raw = envId !== undefined ? envId : import.meta.env?.VITE_GA_MEASUREMENT_ID;
  if (!isValidGaMeasurementId(raw)) return null;
  return raw.trim().toUpperCase();
}

export function getAnalyticsConsent(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): AnalyticsConsentStatus {
  if (!storage) return 'unset';
  try {
    const raw = storage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
    if (raw === 'granted' || raw === 'denied') {
      return raw;
    }
    return 'unset';
  } catch {
    return 'unset';
  }
}

export function setAnalyticsConsent(
  choice: 'granted' | 'denied',
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, choice);
  } catch {
    // Ignore storage quota or private browsing errors so core app flows never break
  }
}

export function sanitizePagePath(rawPath: string): string {
  const withoutHash = rawPath.split('#')[0] ?? '/';
  const withoutQuery = withoutHash.split('?')[0] ?? '/';
  const collapsed = withoutQuery.replace(/\/{2,}/g, '/');
  if (!collapsed.startsWith('/')) {
    return `/${collapsed}`;
  }
  return collapsed || '/';
}

export interface AnalyticsControllerOptions {
  measurementId?: string | null;
  isTauri?: boolean;
  storage?: Storage | null;
  win?: Window | null;
  doc?: Document | null;
}

export interface AnalyticsController {
  isConfigured(): boolean;
  isActive(): boolean;
  getConsent(): AnalyticsConsentStatus;
  setConsent(choice: 'granted' | 'denied'): void;
  trackPageView(pathname?: string, safeTitle?: string): void;
  trackCreateTournamentCtaClick(params: {
    language: AnalyticsLanguage;
    ctaLocation: CreateTournamentCtaLocation;
  }): void;
}

export function createAnalyticsController(
  options: AnalyticsControllerOptions = {}
): AnalyticsController {
  const resolvedId =
    options.measurementId !== undefined
      ? isValidGaMeasurementId(options.measurementId)
        ? options.measurementId.trim().toUpperCase()
        : null
      : resolveConfiguredGaMeasurementId();

  const win = (options.win !== undefined ? options.win : typeof window !== 'undefined' ? window : null) as
    | AnalyticsWindow
    | null;
  const doc = options.doc !== undefined ? options.doc : typeof document !== 'undefined' ? document : null;
  const storage = options.storage !== undefined ? options.storage : win?.localStorage ?? null;
  const runningInTauri = options.isTauri ?? isTauriRuntime();

  let configuredGtag = false;
  const sentPageViews = new Set<string>();
  let lastCtaSignature = '';
  let lastCtaAt = 0;

  function canRunAnalytics(): boolean {
    if (runningInTauri || !resolvedId || !win || !doc) return false;
    return getAnalyticsConsent(storage) === 'granted';
  }

  function ensureGtagInitialized(): boolean {
    if (!canRunAnalytics() || !resolvedId || !win || !doc) return false;

    try {
      win[`ga-disable-${resolvedId}`] = false;

      if (!Array.isArray(win.dataLayer)) {
        win.dataLayer = [];
      }
      if (typeof win.gtag !== 'function') {
        win.gtag = function gtag() {
          // Google's gtag.js strictly requires native `Arguments` objects (not plain Arrays) in dataLayer.
          // eslint-disable-next-line prefer-rest-params
          win.dataLayer?.push(arguments);
        } as unknown as AnalyticsWindow['gtag'];
      }

      const scriptSelector = `script[data-ga-measurement-id="${resolvedId}"]`;
      if (!doc.querySelector(scriptSelector)) {
        const script = doc.createElement('script');
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(resolvedId)}`;
        script.setAttribute('data-ga-measurement-id', resolvedId);
        script.onerror = () => {
          // Silently ignore blocked/offline script loads
        };
        (doc.head ?? doc.documentElement)?.appendChild(script);
      }

      if (!configuredGtag) {
        configuredGtag = true;
        win.gtag?.('js', new Date());
        win.gtag?.('config', resolvedId, {
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
          send_page_view: false,
          anonymize_ip: true
        });
      }

      return true;
    } catch {
      return false;
    }
  }

  function trackPageView(pathname?: string, safeTitle?: string): void {
    if (!ensureGtagInitialized() || !win) return;

    try {
      const cleanPath = sanitizePagePath(pathname ?? win.location?.pathname ?? '/');
      if (sentPageViews.has(cleanPath)) return;
      sentPageViews.add(cleanPath);

      const origin = win.location?.origin && win.location.origin !== 'null' ? win.location.origin : '';
      const payload: Record<string, unknown> = {
        page_path: cleanPath,
        ...(origin ? { page_location: `${origin}${cleanPath}` } : {}),
        ...(safeTitle ? { page_title: safeTitle } : {})
      };

      win.gtag?.('event', 'page_view', payload);
    } catch {
      // Never break app flow due to analytics failure
    }
  }

  function trackCreateTournamentCtaClick(params: {
    language: AnalyticsLanguage;
    ctaLocation: CreateTournamentCtaLocation;
  }): void {
    if (!ensureGtagInitialized() || !win) return;

    try {
      const signature = `${params.language}:${params.ctaLocation}`;
      const now = Date.now();
      if (signature === lastCtaSignature && now - lastCtaAt < 400) {
        return;
      }
      lastCtaSignature = signature;
      lastCtaAt = now;

      win.gtag?.('event', 'create_tournament_cta_click', {
        language: params.language,
        cta_location: params.ctaLocation,
        transport_type: 'beacon'
      });
    } catch {
      // Never break navigation if analytics fails
    }
  }

  function setConsent(choice: 'granted' | 'denied'): void {
    setAnalyticsConsent(choice, storage);
    if (choice === 'denied' && resolvedId && win) {
      win[`ga-disable-${resolvedId}`] = true;
      return;
    }
    if (choice === 'granted') {
      ensureGtagInitialized();
    }
  }

  return {
    isConfigured: () => Boolean(resolvedId && !runningInTauri),
    isActive: () => canRunAnalytics(),
    getConsent: () => (runningInTauri || !resolvedId ? 'denied' : getAnalyticsConsent(storage)),
    setConsent,
    trackPageView,
    trackCreateTournamentCtaClick
  };
}

let sharedController: AnalyticsController | null = null;

export function getAnalyticsController(): AnalyticsController {
  if (!sharedController) {
    sharedController = createAnalyticsController();
  }
  return sharedController;
}

export function initAnalytics(options?: { pathname?: string; safeTitle?: string }): AnalyticsController {
  const controller = getAnalyticsController();
  if (controller.isActive()) {
    controller.trackPageView(options?.pathname, options?.safeTitle);
  }
  return controller;
}
