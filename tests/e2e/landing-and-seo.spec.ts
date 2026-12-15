import { expect, test } from '@playwright/test';

const BASE_PROD_URL = 'https://villasana26enrique.github.io/domino-tournament-manager/';

test.describe('Spanish-Default Landing, Guides, Dark Mode, SEO & /app/ Navigation (E2E)', () => {
  test('renders /, /guia/, /en/, /en/guide/ in default dark mode with valid SEO metadata, real screenshots, zero console errors, and 0px mobile overflow', async ({
    page
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    const pagesToVerify = [
      {
        path: '/',
        lang: 'es',
        expectedHeading: 'Crea y organiza torneos de dominó',
        expectedTitlePattern: /Crear torneo de dominó con método suizo/i,
        expectedDescriptionPattern: /método suizo, individual o por parejas/i,
        canonical: BASE_PROD_URL,
        expectScreenshots: true
      },
      {
        path: '/guia/',
        lang: 'es',
        expectedHeading: 'Cómo organizar un torneo de dominó con método suizo',
        expectedTitlePattern: /método suizo/i,
        expectedDescriptionPattern: /método suizo|sistema suizo/i,
        canonical: `${BASE_PROD_URL}guia/`,
        expectScreenshots: false
      },
      {
        path: '/en/',
        lang: 'en',
        expectedHeading: 'Create & Organize Domino Tournaments',
        expectedTitlePattern: /Create & Organize Swiss System Domino Tournaments/i,
        expectedDescriptionPattern: /Swiss System domino tournaments, individual or fixed pairs/i,
        canonical: `${BASE_PROD_URL}en/`,
        expectScreenshots: true
      },
      {
        path: '/en/guide/',
        lang: 'en',
        expectedHeading: 'How to Organize a Swiss System Domino Tournament',
        expectedTitlePattern: /Swiss System/i,
        expectedDescriptionPattern: /Individual Swiss|Swiss System/i,
        canonical: `${BASE_PROD_URL}en/guide/`,
        expectScreenshots: false
      }
    ];

    for (const target of pagesToVerify) {
      const response = await page.goto(target.path, { waitUntil: 'networkidle' });
      expect(response?.status(), `HTTP status for ${target.path}`).toBe(200);
      await expect(page.locator('html')).toHaveAttribute('lang', target.lang);
      await expect(page.locator('html')).toHaveClass(/dark/);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(target.expectedHeading);
      await expect(page).toHaveTitle(target.expectedTitlePattern);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        'content',
        target.expectedDescriptionPattern
      );

      // Position around Swiss System cleanly without claiming official federation certification
      await expect(
        page
          .locator('main')
          .getByText(target.lang === 'es' ? /método suizo|sistema suizo/i : /Swiss System|Swiss pairing/i)
          .first()
      ).toBeVisible();
      await expect(
        page.getByText(/certificación oficial federativa|federation-certified/i)
      ).toHaveCount(0);

      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', target.canonical);
      await expect(page.locator('link[rel="alternate"][hreflang="es"]')).toHaveCount(1);
      await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(1);
      await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
        'content',
        `${BASE_PROD_URL}og-card.png`
      );
      expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThanOrEqual(2);

      // No Pro upsells/pricing leaked on landing pages
      await expect(page.getByText(/Hazte Pro|Get Pro|\$10/i)).toHaveCount(0);

      // Zero horizontal overflow in dark mode on desktop & mobile viewports
      const docOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(docOverflow, `Overflow on ${target.path}`).toBeLessThanOrEqual(0);

      if (target.expectScreenshots) {
        const imgCount = await page.locator('img').count();
        expect(imgCount).toBeGreaterThanOrEqual(6);
        for (let i = 0; i < imgCount; i += 1) {
          const img = page.locator('img').nth(i);
          await img.scrollIntoViewIfNeeded();
          await expect(async () => {
            const meta = await img.evaluate((el: HTMLImageElement) => ({
              src: el.getAttribute('src') ?? '',
              alt: el.getAttribute('alt') ?? '',
              complete: el.complete,
              naturalWidth: el.naturalWidth
            }));
            expect(meta.alt.trim().length, `Alt missing on ${meta.src}`).toBeGreaterThan(0);
            expect(meta.complete && meta.naturalWidth > 0, `Broken image ${meta.src}`).toBe(true);
          }).toPass({ timeout: 3000 });
        }
        const tabs = page.locator('[data-showcase-tab]');
        expect(await tabs.count()).toBeGreaterThanOrEqual(5);
        const secondTab = tabs.nth(1);
        const expectedSecondSrc = await secondTab.getAttribute('data-src');
        await secondTab.click();
        await expect(secondTab).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator('[data-showcase-stage-img]')).toHaveAttribute(
          'src',
          expectedSecondSrc ?? ''
        );

        // Zero horizontal overflow at mobile 390px in dark & light mode
        const prevViewport = page.viewportSize();
        await page.setViewportSize({ width: 390, height: 844 });
        const mobileDarkOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(mobileDarkOverflow, `Mobile dark overflow on ${target.path}`).toBeLessThanOrEqual(0);
        await page.locator('[data-theme-toggle]').first().click();
        await expect(page.locator('html')).not.toHaveClass(/dark/);
        const mobileLightOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(mobileLightOverflow, `Mobile light overflow on ${target.path}`).toBeLessThanOrEqual(
          0
        );
        await page.locator('[data-theme-toggle]').first().click();
        await expect(page.locator('html')).toHaveClass(/dark/);
        if (prevViewport) {
          await page.setViewportSize(prevViewport);
        }
      }
    }

    expect(errors, `Console/page errors detected: ${errors.join('; ')}`).toEqual([]);
  });

  test('toggles dark <-> light theme persistently across landing & /app/, switches ES <-> EN, and navigates back via footer Acerca de link', async ({
    page
  }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/dark/);

    // Switch landing to Light mode -> persists across navigation to /app/?lang=es
    await page.getByRole('button', { name: 'Cambiar a modo claro' }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    await page.getByRole('link', { name: 'Crear torneo gratis' }).first().click();
    await expect(page).toHaveURL(/\/app\/\?lang=es$/);
    await expect(page.getByText('Organiza tu torneo de dominó en minutos')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    // Toggle back to Dark mode inside /app/
    await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    // Footer "Acerca de" navigates cleanly back to Spanish landing (?view=landing)
    await page.getByRole('contentinfo').getByRole('link', { name: 'Acerca de' }).click();
    await expect(page).toHaveURL(/\?view=landing$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Crea y organiza torneos de dominó'
    );
    await expect(page.locator('html')).toHaveClass(/dark/);

    // Switch to English landing /en/ and launch /app/?lang=en
    await page.getByRole('link', { name: 'EN', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/$/);
    await page.getByRole('link', { name: 'Create a Free Tournament' }).first().click();
    await expect(page).toHaveURL(/\/app\/\?lang=en$/);
    await expect(page.getByText('Run your domino tournament in minutes')).toBeVisible();
  });

  test('shows returning-user banner on /, respects ?view=landing in standalone, and auto-routes legacy standalone PWAs to /app/', async ({
    page
  }) => {
    // Seed an existing tournament at "/" (exact pre-migration origin storage)
    await page.goto('/');
    await page.evaluate(() => {
      window.localStorage.setItem(
        'domino-tournament-manager::tournaments::v1',
        JSON.stringify({
          'trn-legacy-pwa': {
            id: 'trn-legacy-pwa',
            name: 'Copa Legacy Vecinos',
            status: 'draft',
            seed: 'seed-legacy',
            config: {
              format: 'rounds_all_play',
              roundPlanningMode: 'hybrid',
              targetScore: 100,
              roundDurationSeconds: 1500,
              warningBeforeEndSeconds: 120,
              tieBreakerMode: 'points_diff_for',
              maxPhysicalTables: null
            },
            overrideRounds: null,
            plannedRounds: 5,
            currentRoundNumber: 0,
            participants: [],
            plannedByesByRound: {},
            eliminationStages: null,
            ruleSnapshot: null,
            rounds: [],
            resultAuditLogs: [],
            finalChampion: null,
            createdAt: '2026-11-28T10:00:00.000Z',
            startedAt: null,
            completedAt: null,
            updatedAt: '2026-11-28T10:00:00.000Z'
          }
        })
      );
    });

    await page.reload();
    await expect(page.getByText(/1 torneo\(s\) guardado\(s\)/i)).toBeVisible();
    await page.getByRole('link', { name: /Ir a mis torneos/i }).click();
    await expect(page).toHaveURL(/\/app\/\?lang=es$/);
    await expect(page.getByText('Copa Legacy Vecinos')).toBeVisible();

    // Emulate an already-installed standalone PWA:
    // - "/?view=landing" stays on landing (so footer "Acerca de" works inside installed PWA!)
    // - "/" without ?view=landing auto-routes directly to /app/ preserving saved data
    await page.addInitScript(() => {
      window.matchMedia = ((query: string) =>
        ({
          matches: query === '(display-mode: standalone)',
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false
        }) as MediaQueryList) as typeof window.matchMedia;
    });

    await page.goto('/?view=landing');
    await expect(page).toHaveURL(/\?view=landing$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Crea y organiza torneos de dominó'
    );

    await page.goto('/');
    await expect(page).toHaveURL(/\/app\/$/);
    await expect(page.getByText('Copa Legacy Vecinos')).toBeVisible();
  });

  test('detects recoverable tournaments stored only in IndexedDB on landing banner and navigates Guide TOC anchors', async ({
    page
  }) => {
    // Seed a tournament cleanly through /app/ (mirrors to IndexedDB), then wipe localStorage only
    await page.goto('/app/?lang=es');
    await page.evaluate(async () => {
      window.localStorage.clear();
      await new Promise<void>((resolve) => {
        const req = window.indexedDB.deleteDatabase('domino-tournament-manager-db');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    });
    await page.reload();

    await page.getByPlaceholder('Ej. Copa Vecinos del Sábado').fill('Torneo Solo IndexedDB');
    await page.getByRole('button', { name: 'Crear torneo' }).click();
    await expect(page.getByRole('heading', { name: 'Participantes' })).toBeVisible();

    // Evict localStorage completely -> IndexedDB still retains "Torneo Solo IndexedDB"
    await page.evaluate(() => {
      window.localStorage.removeItem('domino-tournament-manager::tournaments::v1');
      window.localStorage.removeItem('domino-tournament-manager::tombstones::v1');
    });

    await page.goto('/?view=landing');
    await expect(page.getByText(/1 torneo\(s\) guardado\(s\)/i)).toBeVisible();

    // Guide TOC internal anchor navigation in ES & EN
    await page.goto('/guia/');
    await page
      .getByRole('navigation', { name: 'Índice de la guía' })
      .getByRole('link', { name: /Sistema suizo de dominó por parejas fijas/i })
      .click();
    await expect(page).toHaveURL(/#metodo-suizo-parejas$/);

    await page
      .getByRole('navigation', { name: 'Índice de la guía' })
      .getByRole('link', { name: /descansos deportivos/i })
      .click();
    await expect(page).toHaveURL(/#descansos-justos$/);

    await page.goto('/en/guide/');
    await page
      .getByRole('navigation', { name: 'Guide contents' })
      .getByRole('link', { name: /Fixed-Pairs Swiss System/i })
      .click();
    await expect(page).toHaveURL(/#swiss-system-pairs$/);

    await page
      .getByRole('navigation', { name: 'Guide contents' })
      .getByRole('link', { name: /tie-breaker/i })
      .click();
    await expect(page).toHaveURL(/#scoring-and-tiebreakers$/);
  });
});
