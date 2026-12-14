import { expect, test } from '@playwright/test';

const LONG_PLAYER_NAMES = [
  'Alejandro Maximiliano De La Cruz',
  'María Fernanda Castellanos',
  'José Gregorio Hernán Valdivieso',
  'Camila Andrea Santamaría',
  'Francisco Javier Montesinos',
  'Valentina Isabel Rodríguez',
  'Sebastián Enrique Villalobos',
  'Daniela Alejandra Peñaloza'
];

test.describe('Mobile Responsive Polish, Completed Summary Overflow & Privacy-First GA4 (E2E)', () => {
  test('renders mobile headers clearly across landing, guides, and /app/ with 0px overflow at 320px and 393px', async ({
    page
  }) => {
    for (const width of [320, 393]) {
      await page.setViewportSize({ width, height: 844 });

      await page.goto('/?view=landing');
      await expect(page.locator('header').getByRole('link', { name: /Guía/i })).toBeVisible();
      await expect(page.locator('header').getByText('Domino Tournament Manager')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        `Overflow on ES landing at ${width}px`
      ).toBeLessThanOrEqual(0);

      await page.goto('/en/');
      await expect(page.locator('header').getByRole('link', { name: /Guide/i })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        `Overflow on EN landing at ${width}px`
      ).toBeLessThanOrEqual(0);

      await page.goto('/guia/');
      await expect(page.locator('header').getByRole('link', { name: 'Inicio' })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        `Overflow on ES guide at ${width}px`
      ).toBeLessThanOrEqual(0);

      await page.goto('/en/guide/');
      await expect(page.locator('header').getByRole('link', { name: 'Overview' })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        `Overflow on EN guide at ${width}px`
      ).toBeLessThanOrEqual(0);

      await page.goto('/app/?lang=es');
      await expect(page.locator('header').getByRole('button', { name: 'Inicio' })).toBeVisible();
      await expect(
        page.locator('header').getByRole('button', { name: /Modalidades y reglamentos/i })
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        `Overflow on /app/ at ${width}px`
      ).toBeLessThanOrEqual(0);
    }
  });

  test('renders Completed Summary cleanly with Champion above exports, sticky Player column, and 0px document overflow at 320, 375, 393, and 430px', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto('/app/?lang=es&demo=1');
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

    await page
      .getByPlaceholder('Ej. Copa Vecinos del Sábado')
      .fill('Copa Larga De Prueba En Pantallas Estrechas');
    await page.getByRole('button', { name: 'Crear torneo' }).click();

    await page.getByRole('button', { name: 'Pegar lista', exact: true }).click();
    await page.getByLabel('Pegar lista de jugadores').fill(LONG_PLAYER_NAMES.join('\n'));
    await page.getByRole('button', { name: 'Agregar lista' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Comenzar torneo' }).click();

    // Verify P0 score validation in UI keeps inputs intact (90-70 rejected under target_score)
    await page.getByRole('button', { name: 'Anotar puntos' }).first().click();
    const inputA = page.getByLabel(/Puntos Pareja A/i);
    const inputB = page.getByLabel(/Puntos Pareja B/i);
    await inputA.fill('90');
    await inputB.fill('70');
    await expect(page.getByRole('alert')).toContainText(/100/);
    await expect(inputA).toHaveValue('90');
    await expect(inputB).toHaveValue('70');
    await page.getByRole('button', { name: 'Cancelar' }).click();

    // Advance tournament to completion using demo simulation
    const championRegion = page.getByRole('region', { name: 'Campeón Individual' });
    for (let i = 0; i < 6; i += 1) {
      if ((await championRegion.count()) > 0) break;
      const simBtn = page.getByRole('button', { name: /Simular resultados/i });
      if ((await simBtn.count()) > 0) {
        await simBtn.click();
      }
      const finishBtn = page.getByRole('button', { name: 'Finalizar torneo' });
      if ((await finishBtn.count()) > 0) {
        await expect(finishBtn).toBeEnabled();
        await finishBtn.click();
        break;
      }
      const advanceBtn = page.getByRole('button', { name: 'Siguiente ronda' });
      await expect(advanceBtn).toBeEnabled();
      await advanceBtn.click();
      await expect(simBtn.or(championRegion)).toBeVisible();
    }

    await expect(championRegion).toBeVisible();

    for (const width of [320, 375, 393, 430]) {
      await page.setViewportSize({ width, height: 844 });

      const layoutMetrics = await page.evaluate(() => {
        const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
        const championSection = document.querySelector('section[aria-label="Campeón Individual"]');
        const exportBar = document.querySelector('[data-testid="completed-export-actions"]');
        const stickyHeader = document.querySelector('.standings-sticky-header');
        const tableWrapper = stickyHeader?.closest('.overflow-x-auto');
        return {
          docOverflow,
          championTop: championSection?.getBoundingClientRect().top ?? 0,
          exportTop: exportBar?.getBoundingClientRect().top ?? 0,
          stickyPosition: stickyHeader ? window.getComputedStyle(stickyHeader).position : '',
          tableOverflowX: tableWrapper ? window.getComputedStyle(tableWrapper).overflowX : ''
        };
      });

      expect(layoutMetrics.docOverflow, `Completed summary overflow at ${width}px`).toBeLessThanOrEqual(0);
      expect(
        layoutMetrics.championTop,
        `Champion banner must appear above export actions at ${width}px`
      ).toBeLessThan(layoutMetrics.exportTop);
      expect(layoutMetrics.stickyPosition).toBe('sticky');
      expect(layoutMetrics.tableOverflowX).toBe('auto');

      await expect(page.getByText(/Desliza horizontalmente para ver más columnas/i)).toBeVisible();
    }
  });

  test('disables GA4 by default when unconfigured, opens Privacy & Analytics modal cleanly, and omits external GA resources from sw.js', async ({
    page
  }) => {
    const gaRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('googletagmanager.com') || url.includes('google-analytics.com')) {
        gaRequests.push(url);
      }
    });

    await page.goto('/?view=landing');
    await expect(page.locator('[data-analytics-consent-banner]')).toHaveCount(0);

    // Open Privacy & Analytics info dialog from footer
    await page.getByRole('contentinfo').getByRole('button', { name: 'Privacidad y estadísticas' }).click();
    await expect(page.getByRole('dialog', { name: 'Privacidad y estadísticas básicas' })).toBeVisible();
    await expect(page.getByText(/NUNCA se envía ni se rastrea/i)).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar' }).click();

    await page.goto('/app/?lang=es');
    await expect(page.locator('[data-analytics-consent-banner]')).toHaveCount(0);
    await page.getByRole('contentinfo').getByRole('button', { name: 'Privacidad y estadísticas' }).click();
    await expect(page.getByRole('dialog', { name: 'Privacidad y estadísticas básicas' })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar' }).click();

    expect(gaRequests).toEqual([]);

    // Service Worker precache must never include screenshots or Google Analytics URLs
    const swResp = await page.request.get('/sw.js');
    expect(swResp.status()).toBe(200);
    const swText = await swResp.text();
    expect(swText).not.toContain('screenshots/');
    expect(swText).not.toContain('googletagmanager.com');
    expect(swText).not.toContain('google-analytics.com');
  });
});
