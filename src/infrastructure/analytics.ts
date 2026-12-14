import type { PairFormationMode, TournamentModality } from '../core/domain/types.js';
import { isTauriRuntime } from './runtime-repository.js';

export const ANALYTICS_CONSENT_STORAGE_KEY = 'domino_tm_analytics_consent_v1';
export const ANALYTICS_PENDING_CTA_STORAGE_KEY = 'domino_tm_pending_cta_v1';
export const PENDING_CTA_MAX_AGE_MS = 30_000;

export type AnalyticsConsentStatus = 'granted' | 'denied' | 'unset';
export type AnalyticsLanguage = 'es' | 'en';
export type CreateTournamentCtaLocation = 'hero' | 'bottom_cta' | 'guide_cta';
export type PlayerCountBucket = '0-8' | '9-16' | '17-32' | '33+';
export type PdfExportType = 'rules' | 'final_report' | 'table_sheets' | 'assignments_list';

/**
 * Product-funnel milestones sent to GA4 so they can be marked as key events.
 * Only enum-like values and coarse numbers are allowed: never tournament,
 * player or club names.
 */
export type AnalyticsKeyEvent =
  | { name: 'tournament_created'; modality: TournamentModality; pairFormationMode?: PairFormationMode }
  | { name: 'tournament_started'; modality: TournamentModality; playerCount: number }
  | { name: 'tournament_completed'; modality: TournamentModality; roundsPlayed: number }
  | { name: 'pdf_exported'; pdfType: PdfExportType };

const ALLOWED_MODALITIES: ReadonlySet<string> = new Set<TournamentModality>([
  'individual_rotating_pairs',
  'fixed_pairs'
]);
const ALLOWED_PAIR_FORMATION_MODES: ReadonlySet<string> = new Set<PairFormationMode>([
  'manual',
  'random_draw'
]);
const ALLOWED_PDF_TYPES: ReadonlySet<string> = new Set<PdfExportType>([
  'rules',
  'final_report',
  'table_sheets',
  'assignments_list'
]);

export function bucketPlayerCount(count: number): PlayerCountBucket {
  if (!Number.isFinite(count) || count <= 8) return '0-8';
  if (count <= 16) return '9-16';
  if (count <= 32) return '17-32';
  return '33+';
}

function pickAllowed(value: unknown, allowed: ReadonlySet<string>): string | undefined {
  return typeof value === 'string' && allowed.has(value) ? value : undefined;
}

function buildKeyEventParams(event: AnalyticsKeyEvent): Record<string, unknown> | null {
  switch (event.name) {
    case 'tournament_created': {
      const modality = pickAllowed(event.modality, ALLOWED_MODALITIES);
      const mode =
        modality === 'fixed_pairs'
          ? pickAllowed(event.pairFormationMode, ALLOWED_PAIR_FORMATION_MODES)
          : undefined;
      return {
        ...(modality ? { modality } : {}),
        ...(mode ? { pair_formation_mode: mode } : {})
      };
    }
    case 'tournament_started': {
      const modality = pickAllowed(event.modality, ALLOWED_MODALITIES);
      return {
        ...(modality ? { modality } : {}),
        player_count_bucket: bucketPlayerCount(event.playerCount)
      };
    }
    case 'tournament_completed': {
      const modality = pickAllowed(event.modality, ALLOWED_MODALITIES);
      const rounds = Number.isFinite(event.roundsPlayed)
        ? Math.min(99, Math.max(0, Math.floor(event.roundsPlayed)))
        : 0;
      return { ...(modality ? { modality } : {}), rounds_played: rounds };
    }
    case 'pdf_exported': {
      const pdfType = pickAllowed(event.pdfType, ALLOWED_PDF_TYPES);
      return pdfType ? { pdf_type: pdfType } : null;
    }
    default:
      return null;
  }
}

type GtagFn = {
  (command: 'js', date: Date): void;
  (command: 'set', params: Record<string, unknown>): void;
  (command: 'config', targetId: string, params?: Record<string, unknown>): void;
  (command: 'event', eventName: string, params?: Record<string, unknown>): void;
};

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

export function buildSanitizedPageLocation(
  win: Pick<Window, 'location'> | null | undefined,
  pathname?: string
): { pagePath: string; pageLocation?: string } {
  const pagePath = sanitizePagePath(pathname ?? win?.location?.pathname ?? '/');
  const origin =
    win?.location?.origin && win.location.origin !== 'null' ? win.location.origin : '';
  return origin ? { pagePath, pageLocation: `${origin}${pagePath}` } : { pagePath };
}

export function sanitizePageReferrer(rawReferrer: string | undefined | null): string | undefined {
  if (typeof rawReferrer !== 'string' || !rawReferrer.trim()) {
    return undefined;
  }
  try {
    const parsed = new URL(rawReferrer);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    return `${parsed.origin}${sanitizePagePath(parsed.pathname)}`;
  } catch {
    return undefined;
  }
}

export interface AnalyticsControllerOptions {
  measurementId?: string | null;
  isTauri?: boolean;
  storage?: Storage | null;
  sessionStorage?: Storage | null;
  win?: Window | null;
  doc?: Document | null;
}

export interface TrackCreateTournamentCtaParams {
  language: AnalyticsLanguage;
  ctaLocation: CreateTournamentCtaLocation;
  sourcePath?: string;
  sourceLocation?: string;
}

export interface AnalyticsController {
  isConfigured(): boolean;
  isActive(): boolean;
  getConsent(): AnalyticsConsentStatus;
  setConsent(choice: 'granted' | 'denied'): void;
  trackPageView(pathname?: string, safeTitle?: string): void;
  trackCreateTournamentCtaClick(params: TrackCreateTournamentCtaParams): void;
  trackKeyEvent(event: AnalyticsKeyEvent): void;
  queueCreateTournamentCtaClick(params: {
    language: AnalyticsLanguage;
    ctaLocation: CreateTournamentCtaLocation;
  }): boolean;
  flushPendingCreateTournamentCtaClick(): boolean;
}

interface PendingCtaRecord {
  language: AnalyticsLanguage;
  ctaLocation: CreateTournamentCtaLocation;
  sourcePath: string;
  sourceLocation?: string;
  queuedAt: number;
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
  const sessionStore =
    options.sessionStorage !== undefined ? options.sessionStorage : win?.sessionStorage ?? null;
  const runningInTauri = options.isTauri ?? isTauriRuntime();

  let configuredGtag = false;
  const sentPageViews = new Set<string>();
  let lastCtaSignature = '';
  let lastCtaAt = 0;

  function canRunAnalytics(): boolean {
    if (runningInTauri || !resolvedId || !win || !doc) return false;
    return getAnalyticsConsent(storage) === 'granted';
  }

  function buildSanitizedPageFields(pathname?: string): Record<string, unknown> {
    const { pagePath, pageLocation } = buildSanitizedPageLocation(win, pathname);
    const cleanReferrer = sanitizePageReferrer(doc?.referrer) ?? '';
    return {
      page_path: pagePath,
      ...(pageLocation ? { page_location: pageLocation } : {}),
      page_referrer: cleanReferrer
    };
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
        const pageFields = buildSanitizedPageFields();
        // Apply sanitized page_location/page_referrer BEFORE gtag('js') so automatic container hits inherit them.
        win.gtag?.('set', pageFields);
        win.gtag?.('js', new Date());
        win.gtag?.('config', resolvedId, {
          ...pageFields,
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
    if (!ensureGtagInitialized() || !win || !resolvedId) return;

    try {
      const pageFields = buildSanitizedPageFields(pathname);
      const cleanPath = String(pageFields.page_path);
      if (sentPageViews.has(cleanPath)) return;
      sentPageViews.add(cleanPath);

      const payload: Record<string, unknown> = {
        send_to: resolvedId,
        ...pageFields,
        ...(safeTitle ? { page_title: safeTitle } : {})
      };

      win.gtag?.('event', 'page_view', payload);
    } catch {
      // Never break app flow due to analytics failure
    }
  }

  function trackCreateTournamentCtaClick(params: TrackCreateTournamentCtaParams): void {
    if (!ensureGtagInitialized() || !win || !resolvedId) return;

    try {
      const signature = `${params.language}:${params.ctaLocation}:${params.sourcePath ?? ''}`;
      const now = Date.now();
      if (signature === lastCtaSignature && now - lastCtaAt < 400) {
        return;
      }
      lastCtaSignature = signature;
      lastCtaAt = now;

      const cleanSourceLocation = sanitizePageReferrer(params.sourceLocation);
      const pageFields =
        params.sourcePath !== undefined || cleanSourceLocation !== undefined
          ? {
              page_path: sanitizePagePath(params.sourcePath ?? '/'),
              ...(cleanSourceLocation ? { page_location: cleanSourceLocation } : {}),
              page_referrer: ''
            }
          : buildSanitizedPageFields();

      win.gtag?.('event', 'create_tournament_cta_click', {
        send_to: resolvedId,
        language: params.language,
        cta_language: params.language,
        cta_location: params.ctaLocation,
        ...pageFields,
        transport_type: 'beacon'
      });
    } catch {
      // Never break navigation if analytics fails
    }
  }

  function trackKeyEvent(event: AnalyticsKeyEvent): void {
    if (!ensureGtagInitialized() || !win || !resolvedId) return;
    try {
      const params = buildKeyEventParams(event);
      if (!params) return;
      win.gtag?.('event', event.name, {
        send_to: resolvedId,
        ...params,
        ...buildSanitizedPageFields()
      });
    } catch {
      // Never break app flow due to analytics failure
    }
  }

  function queueCreateTournamentCtaClick(params: {
    language: AnalyticsLanguage;
    ctaLocation: CreateTournamentCtaLocation;
  }): boolean {
    if (!canRunAnalytics() || !win || !sessionStore) return false;

    try {
      const { pagePath, pageLocation } = buildSanitizedPageLocation(win);
      const record: PendingCtaRecord = {
        language: params.language,
        ctaLocation: params.ctaLocation,
        sourcePath: pagePath,
        ...(pageLocation ? { sourceLocation: pageLocation } : {}),
        queuedAt: Date.now()
      };
      sessionStore.setItem(ANALYTICS_PENDING_CTA_STORAGE_KEY, JSON.stringify(record));
      return true;
    } catch {
      return false;
    }
  }

  function flushPendingCreateTournamentCtaClick(): boolean {
    if (!canRunAnalytics() || !sessionStore) return false;

    let raw: string | null = null;
    try {
      raw = sessionStore.getItem(ANALYTICS_PENDING_CTA_STORAGE_KEY);
      if (raw !== null) {
        sessionStore.removeItem(ANALYTICS_PENDING_CTA_STORAGE_KEY);
      }
    } catch {
      return false;
    }

    if (!raw) return false;

    try {
      const parsed = JSON.parse(raw) as Partial<PendingCtaRecord>;
      if (
        (parsed.language !== 'es' && parsed.language !== 'en') ||
        (parsed.ctaLocation !== 'hero' &&
          parsed.ctaLocation !== 'bottom_cta' &&
          parsed.ctaLocation !== 'guide_cta') ||
        typeof parsed.queuedAt !== 'number' ||
        Date.now() - parsed.queuedAt < 0 ||
        Date.now() - parsed.queuedAt > PENDING_CTA_MAX_AGE_MS
      ) {
        return false;
      }

      const cleanSourcePath = sanitizePagePath(
        typeof parsed.sourcePath === 'string' ? parsed.sourcePath : '/'
      );
      const cleanSourceLocation = sanitizePageReferrer(parsed.sourceLocation);

      trackCreateTournamentCtaClick({
        language: parsed.language,
        ctaLocation: parsed.ctaLocation,
        sourcePath: cleanSourcePath,
        ...(cleanSourceLocation ? { sourceLocation: cleanSourceLocation } : {})
      });
      return true;
    } catch {
      return false;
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
    trackCreateTournamentCtaClick,
    trackKeyEvent,
    queueCreateTournamentCtaClick,
    flushPendingCreateTournamentCtaClick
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
    controller.flushPendingCreateTournamentCtaClick();
    controller.trackPageView(options?.pathname, options?.safeTitle);
  }
  return controller;
}
