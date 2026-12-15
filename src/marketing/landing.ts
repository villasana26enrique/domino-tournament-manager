import '../ui/styles/index.css';
import './landing.css';
import {
  initAnalytics,
  type AnalyticsLanguage,
  type CreateTournamentCtaLocation
} from '../infrastructure/analytics.js';
import { mountMarketingAnalyticsUi } from '../infrastructure/analytics-consent-ui.js';
import { countRecoverableBrowserTournaments } from '../infrastructure/browser-local-repository.js';
import {
  applyThemeToDocument,
  detectInitialTheme,
  saveTheme,
  type ThemeMode
} from '../infrastructure/theme-store.js';

async function initReturningUserBanner(): Promise<void> {
  const banner = document.querySelector<HTMLElement>('[data-returning-banner]');
  if (!banner) return;

  const count = await countRecoverableBrowserTournaments();
  if (count <= 0) return;

  const countEl = banner.querySelector<HTMLElement>('[data-returning-count]');
  if (countEl) {
    countEl.textContent = String(count);
  }
  banner.classList.remove('hidden');
}

function syncThemeToggleButtons(theme: ThemeMode): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]');
  const isEs = document.documentElement.lang.toLowerCase().startsWith('es');

  for (const btn of buttons) {
    const label =
      theme === 'dark'
        ? isEs
          ? 'Cambiar a modo claro'
          : 'Switch to light mode'
        : isEs
          ? 'Cambiar a modo oscuro'
          : 'Switch to dark mode';

    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');

    const sunIcon = btn.querySelector<HTMLElement>('[data-theme-icon="sun"]');
    const moonIcon = btn.querySelector<HTMLElement>('[data-theme-icon="moon"]');
    if (sunIcon) sunIcon.classList.toggle('hidden', theme !== 'dark');
    if (moonIcon) moonIcon.classList.toggle('hidden', theme === 'dark');
  }
}

function initThemeToggle(): void {
  let currentTheme = detectInitialTheme();
  applyThemeToDocument(currentTheme);
  syncThemeToggleButtons(currentTheme);

  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]');
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
      saveTheme(currentTheme);
      syncThemeToggleButtons(currentTheme);
    });
  }
}

function initMarketingAnalytics(): void {
  const locale: AnalyticsLanguage = document.documentElement.lang.toLowerCase().startsWith('en')
    ? 'en'
    : 'es';
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const safeTitle = document.title || 'Domino Tournament Manager';

  const controller = initAnalytics({ pathname, safeTitle });
  mountMarketingAnalyticsUi({ controller, locale, pathname, safeTitle });

  const ctaLinks = document.querySelectorAll<HTMLElement>(
    '[data-analytics-cta="create_tournament"]'
  );
  for (const cta of ctaLinks) {
    cta.addEventListener('click', (event: MouseEvent) => {
      const locAttr = cta.getAttribute('data-cta-location');
      const ctaLocation: CreateTournamentCtaLocation =
        locAttr === 'bottom_cta' || locAttr === 'guide_cta' ? locAttr : 'hero';

      const anchor = cta instanceof HTMLAnchorElement ? cta : null;
      const rawHref = anchor?.getAttribute('href');
      const isPlainSameTabClick =
        event.button === 0 &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        !event.altKey &&
        (!anchor?.target || anchor.target === '_self');

      let isSameOrigin = false;
      if (anchor && rawHref && typeof window !== 'undefined') {
        try {
          isSameOrigin =
            new URL(anchor.href, window.location.href).origin === window.location.origin;
        } catch {
          isSameOrigin = false;
        }
      }

      if (isPlainSameTabClick && isSameOrigin && controller.isActive()) {
        const queued = controller.queueCreateTournamentCtaClick({
          language: locale,
          ctaLocation
        });
        if (queued) {
          return;
        }
      }

      controller.trackCreateTournamentCtaClick({
        language: locale,
        ctaLocation
      });
    });
  }
}

function initScrolledHeader(): void {
  const header = document.querySelector<HTMLElement>('.cm-header');
  if (!header) return;

  const update = () => {
    header.classList.toggle('cm-header--scrolled', window.scrollY > 12);
  };
  update();
  window.addEventListener('scroll', update, { passive: true });
}

function initShowcaseTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-showcase-tab]'));
  const stageImg = document.querySelector<HTMLImageElement>('[data-showcase-stage-img]');
  const captionEl = document.querySelector<HTMLElement>('[data-showcase-caption]');
  if (tabs.length === 0 || !stageImg) return;

  const activateTab = (target: HTMLButtonElement) => {
    const nextSrc = target.getAttribute('data-src');
    const nextAlt = target.getAttribute('data-alt');
    const nextCaption = target.getAttribute('data-caption');

    for (const tab of tabs) {
      const selected = tab === target;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
    }

    if (nextSrc && stageImg.getAttribute('src') !== nextSrc) {
      stageImg.setAttribute('src', nextSrc);
    }
    if (nextAlt) {
      stageImg.setAttribute('alt', nextAlt);
    }
    if (captionEl && nextCaption) {
      captionEl.textContent = nextCaption;
    }
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        const next = tabs[(index + 1) % tabs.length];
        if (next) {
          activateTab(next);
          next.focus();
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        const prev = tabs[(index - 1 + tabs.length) % tabs.length];
        if (prev) {
          activateTab(prev);
          prev.focus();
        }
      }
    });
  });
}

function initMarketingPage(): void {
  initThemeToggle();
  initScrolledHeader();
  initShowcaseTabs();
  void initReturningUserBanner();
  initMarketingAnalytics();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMarketingPage);
  } else {
    initMarketingPage();
  }
}
