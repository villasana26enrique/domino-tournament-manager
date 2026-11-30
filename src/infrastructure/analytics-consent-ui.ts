import {
  getAnalyticsConsent,
  type AnalyticsConsentStatus,
  type AnalyticsController,
  type AnalyticsLanguage
} from './analytics.js';

export interface AnalyticsUiCopy {
  bannerTitle: string;
  bannerBody: string;
  acceptBtn: string;
  declineBtn: string;
  privacyLinkLabel: string;
  modalTitle: string;
  modalIntro: string;
  collectedTitle: string;
  collectedItems: string[];
  neverCollectedTitle: string;
  neverCollectedItems: string[];
  statusActive: string;
  statusDeclined: string;
  statusUnset: string;
  statusDisabledConfig: string;
  acceptStatsBtn: string;
  revokeStatsBtn: string;
  closeBtn: string;
}

export function getAnalyticsUiCopy(locale: AnalyticsLanguage): AnalyticsUiCopy {
  if (locale === 'en') {
    return {
      bannerTitle: 'Basic anonymous statistics',
      bannerBody:
        'Can we measure page visits and button clicks with Google Analytics 4? Tournaments, player names, scores, and local backups are never sent.',
      acceptBtn: 'Accept',
      declineBtn: 'Decline',
      privacyLinkLabel: 'Privacy & Analytics',
      modalTitle: 'Privacy & Basic Statistics',
      modalIntro:
        'Domino Tournament Manager runs offline-first in your browser or installed app. Your tournament data always stays on your device.',
      collectedTitle: 'What is measured only if you accept (GA4):',
      collectedItems: [
        'Visits to the landing page, organizer guides, and /app/.',
        'Clicks on the “Create a Free Tournament” button (language and button placement only).',
        'General traffic source, country, and device category aggregated by Google Analytics 4.'
      ],
      neverCollectedTitle: 'What is NEVER sent or tracked:',
      neverCollectedItems: [
        'Player names, tournament names, match scores, standings, or brackets.',
        'Organizer PINs, Pro keys, JSON backup contents, or URL query parameters.',
        'Personalized ads, Google Signals, or cross-site advertising profiles.'
      ],
      statusActive: 'Current preference: Accepted (basic anonymous stats active).',
      statusDeclined: 'Current preference: Declined (no analytics scripts or cookies loaded).',
      statusUnset: 'Current preference: Pending choice (no analytics scripts loaded yet).',
      statusDisabledConfig:
        'Google Analytics is currently disabled in this build (no measurement ID configured).',
      acceptStatsBtn: 'Allow basic stats',
      revokeStatsBtn: 'Decline / disable stats',
      closeBtn: 'Close'
    };
  }

  return {
    bannerTitle: 'Estadísticas básicas y privacidad',
    bannerBody:
      '¿Permites medir visitas y clics de inicio con Google Analytics 4? Nunca enviamos nombres de jugadores, torneos, puntajes ni respaldos.',
    acceptBtn: 'Aceptar',
    declineBtn: 'Rechazar',
    privacyLinkLabel: 'Privacidad y estadísticas',
    modalTitle: 'Privacidad y estadísticas básicas',
    modalIntro:
      'Domino Tournament Manager funciona en tu propio dispositivo y sin internet. Toda la información de tus torneos permanece local.',
    collectedTitle: 'Qué se mide únicamente si aceptas (GA4):',
    collectedItems: [
      'Visitas a la página de inicio, guías del organizador y acceso a /app/.',
      'Clics en el botón «Crear torneo gratis» (solo idioma y ubicación del botón).',
      'Procedencia general del tráfico, país y tipo de dispositivo de forma agregada.'
    ],
    neverCollectedTitle: 'Qué NUNCA se envía ni se rastrea:',
    neverCollectedItems: [
      'Nombres de participantes, nombres de torneos, marcadores ni clasificaciones.',
      'PIN de organizador, claves Pro, contenido de respaldos JSON ni parámetros de URL.',
      'Publicidad personalizada, Google Signals ni perfiles individuales.'
    ],
    statusActive: 'Preferencia actual: Aceptadas (medición básica anónima activa).',
    statusDeclined: 'Preferencia actual: Rechazadas (sin scripts ni cookies analíticas).',
    statusUnset: 'Preferencia actual: Pendiente de decisión (no se cargan scripts aún).',
    statusDisabledConfig:
      'Google Analytics está desactivado en esta compilación (sin identificador configurado).',
    acceptStatsBtn: 'Aceptar estadísticas básicas',
    revokeStatsBtn: 'Rechazar / desactivar',
    closeBtn: 'Cerrar'
  };
}

export function describeConsentStatus(
  configured: boolean,
  consent: AnalyticsConsentStatus,
  copy: AnalyticsUiCopy
): string {
  if (!configured) return copy.statusDisabledConfig;
  if (consent === 'granted') return copy.statusActive;
  if (consent === 'denied') return copy.statusDeclined;
  return copy.statusUnset;
}

export function mountMarketingAnalyticsUi(options: {
  controller: AnalyticsController;
  locale: AnalyticsLanguage;
  pathname: string;
  safeTitle: string;
}): void {
  if (typeof document === 'undefined') return;
  const { controller, locale, pathname, safeTitle } = options;
  const copy = getAnalyticsUiCopy(locale);

  const triggers = document.querySelectorAll<HTMLButtonElement>('[data-analytics-privacy-trigger]');
  for (const trigger of triggers) {
    trigger.addEventListener('click', () => openPrivacyModal());
  }

  let bannerEl: HTMLElement | null = null;
  let modalEl: HTMLElement | null = null;

  function renderBannerIfNeeded(): void {
    const shouldShow = controller.isConfigured() && controller.getConsent() === 'unset';
    if (!shouldShow) {
      bannerEl?.remove();
      bannerEl = null;
      return;
    }
    if (bannerEl) return;

    const container = document.createElement('aside');
    container.setAttribute('role', 'region');
    container.setAttribute('aria-label', copy.bannerTitle);
    container.setAttribute('data-analytics-consent-banner', 'true');
    container.className =
      'fixed inset-x-3 bottom-3 z-40 mx-auto max-w-3xl rounded-2xl border border-stone-200 bg-white p-4 shadow-xl sm:inset-x-6';

    const row = document.createElement('div');
    row.className = 'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between';

    const textCol = document.createElement('div');
    textCol.className = 'space-y-1 text-xs';

    const title = document.createElement('p');
    title.className = 'font-bold text-stone-900';
    title.textContent = copy.bannerTitle;

    const body = document.createElement('p');
    body.className = 'leading-relaxed text-stone-600';
    body.textContent = copy.bannerBody;

    textCol.append(title, body);

    const actions = document.createElement('div');
    actions.className = 'flex shrink-0 flex-wrap items-center gap-2';

    const declineBtn = document.createElement('button');
    declineBtn.type = 'button';
    declineBtn.className =
      'rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100';
    declineBtn.textContent = copy.declineBtn;
    declineBtn.addEventListener('click', () => {
      controller.setConsent('denied');
      renderBannerIfNeeded();
    });

    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className =
      'rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700';
    acceptBtn.textContent = copy.acceptBtn;
    acceptBtn.addEventListener('click', () => {
      controller.setConsent('granted');
      controller.trackPageView(pathname, safeTitle);
      renderBannerIfNeeded();
    });

    actions.append(declineBtn, acceptBtn);
    row.append(textCol, actions);
    container.appendChild(row);
    document.body.appendChild(container);
    bannerEl = container;
  }

  function closePrivacyModal(): void {
    modalEl?.remove();
    modalEl = null;
  }

  function openPrivacyModal(): void {
    closePrivacyModal();

    const backdrop = document.createElement('div');
    backdrop.className =
      'fixed inset-0 z-50 flex items-center justify-center bg-stone-950/65 p-4 backdrop-blur-xs';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', copy.modalTitle);

    const card = document.createElement('div');
    card.className = 'w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl';

    const heading = document.createElement('h2');
    heading.className = 'text-base font-bold text-stone-900';
    heading.textContent = copy.modalTitle;

    const intro = document.createElement('p');
    intro.className = 'mt-2 text-xs leading-relaxed text-stone-600';
    intro.textContent = copy.modalIntro;

    const statusBox = document.createElement('p');
    statusBox.className =
      'mt-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-800';
    statusBox.textContent = describeConsentStatus(
      controller.isConfigured(),
      controller.isConfigured() ? getAnalyticsConsent() : 'denied',
      copy
    );

    const makeSection = (headingText: string, items: string[], accentClass: string) => {
      const wrap = document.createElement('div');
      wrap.className = 'mt-3 space-y-1';
      const h = document.createElement('h3');
      h.className = `text-xs font-bold ${accentClass}`;
      h.textContent = headingText;
      const ul = document.createElement('ul');
      ul.className = 'list-disc space-y-1 pl-4 text-xs text-stone-600';
      for (const item of items) {
        const li = document.createElement('li');
        li.textContent = item;
        ul.appendChild(li);
      }
      wrap.append(h, ul);
      return wrap;
    };

    const actions = document.createElement('div');
    actions.className = 'mt-5 flex flex-wrap justify-end gap-2';

    if (controller.isConfigured()) {
      const declineBtn = document.createElement('button');
      declineBtn.type = 'button';
      declineBtn.className =
        'rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100';
      declineBtn.textContent = copy.revokeStatsBtn;
      declineBtn.addEventListener('click', () => {
        controller.setConsent('denied');
        renderBannerIfNeeded();
        closePrivacyModal();
      });

      const acceptBtn = document.createElement('button');
      acceptBtn.type = 'button';
      acceptBtn.className =
        'rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700';
      acceptBtn.textContent = copy.acceptStatsBtn;
      acceptBtn.addEventListener('click', () => {
        controller.setConsent('granted');
        controller.trackPageView(pathname, safeTitle);
        renderBannerIfNeeded();
        closePrivacyModal();
      });

      actions.append(declineBtn, acceptBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className =
      'rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100';
    closeBtn.textContent = copy.closeBtn;
    closeBtn.addEventListener('click', closePrivacyModal);
    actions.appendChild(closeBtn);

    card.append(
      heading,
      intro,
      statusBox,
      makeSection(copy.collectedTitle, copy.collectedItems, 'text-emerald-900'),
      makeSection(copy.neverCollectedTitle, copy.neverCollectedItems, 'text-stone-900'),
      actions
    );
    backdrop.appendChild(card);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closePrivacyModal();
    });

    document.body.appendChild(backdrop);
    modalEl = backdrop;
  }

  renderBannerIfNeeded();
}
