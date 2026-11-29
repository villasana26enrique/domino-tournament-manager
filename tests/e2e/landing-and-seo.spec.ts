import { expect, test } from '@playwright/test';

const BASE_PROD_URL = 'https://villasana26enrique.github.io/domino-tournament-manager/';

test.describe('Landing Pages, Bilingual Guides, SEO & Legacy Standalone Transition (E2E)', () => {
  test('renders /, /es/, /guide/, /es/guia/ with valid SEO metadata, real screenshots, zero console errors, and 0px mobile overflow', async ({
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
        lang: 'en',
        expectedHeading: 'Organize Domino Tournaments in Minutes',
        canonical: BASE_PROD_URL,
        expectScreenshots: true
      },
      {
        path: '/es/',
        lang: 'es',
        expectedHeading: 'Organiza torneos de dominó en minutos',
        canonical: `${BASE_PROD_URL}es/`,
        expectScreenshots: true
      },
      {
        path: '/guide/',
        lang: 'en',
        expectedHeading: 'How to Organize a Rotating-Pairs Domino Tournament',
        canonical: `${BASE_PROD_URL}guide/`,
        expectScreenshots: false
      },
      {
        path: '/es/guia/',
        lang: 'es',
        expectedHeading: 'Cómo organizar un torneo de dominó con parejas rotativas',
        canonical: `${BASE_PROD_URL}es/guia/`,
        expectScreenshots: false
      }
    ];

    for (const target of pagesToVerify) {
      const response = await page.goto(target.path, { waitUntil: 'networkidle' });
      expect(response?.status(), `HTTP status for ${target.path}`).toBe(200);
      await expect(page.locator('html')).toHaveAttribute('lang', target.lang);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(target.expectedHeading);

      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', target.canonical);
      await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(1);
      await expect(page.locator('link[rel="alternate"][hreflang="es"]')).toHaveCount(1);
      await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
        'content',
        `${BASE_PROD_URL}og-card.png`
      );
      expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThanOrEqual(2);

      // No Pro upsells/pricing leaked on landing pages
      await expect(page.getByText(/Hazte Pro|Get Pro|\$10/i)).toHaveCount(0);

      // Verify zero horizontal overflow across current viewport (runs on both desktop 1280px & mobile 390px)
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
      }
    }

    expect(errors, `Console/page errors detected: ${errors.join('; ')}`).toEqual([]);
  });

  test('switches cleanly between EN/ES pages and launches /app/ in the chosen language', async ({
    page
  }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'ES', exact: true }).click();
    await expect(page).toHaveURL(/\/es\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Organiza torneos de dominó en minutos'
    );

    await page.getByRole('link', { name: 'Crear torneo gratis' }).first().click();
    await expect(page).toHaveURL(/\/app\/\?lang=es$/);
    await expect(page.getByText('Organiza tu torneo de dominó en minutos')).toBeVisible();
  });

  test('shows returning-user banner when local tournaments exist and redirects legacy standalone PWAs straight to /app/', async ({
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
    await expect(page.getByText(/1 saved tournament\(s\)/i)).toBeVisible();
    await page.getByRole('link', { name: /Resume my tournaments/i }).click();
    await expect(page).toHaveURL(/\/app\/$/);
    await expect(page.getByText('Copa Legacy Vecinos')).toBeVisible();

    // Emulate an already-installed standalone PWA opening "/" -> auto-routes cleanly to /app/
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

    await page.goto('/');
    await expect(page).toHaveURL(/\/app\/$/);
    await expect(page.getByText('Copa Legacy Vecinos')).toBeVisible();
  });
});
