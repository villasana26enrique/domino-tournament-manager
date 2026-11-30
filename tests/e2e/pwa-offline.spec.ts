import { expect, test } from '@playwright/test';

test.describe('PWA Installability, /app/ Route, IndexedDB Recovery & Real Offline Mode', () => {
  test('serves valid PWA manifest, service worker from /app/, works offline in EN/ES, and recovers from IndexedDB', async ({
    page,
    context
  }) => {
    await page.goto('/app/');

    // 1. App route SEO, Open Graph & JSON-LD checks
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /domino tournament/i
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /og-card\.png$/
    );
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#065f46');
    const jsonLdText = await page.locator('script[type="application/ld+json"]').textContent();
    expect(jsonLdText).toContain('SoftwareApplication');

    // 2. Static PWA, SEO & screenshot assets return HTTP 200
    for (const assetPath of [
      '/manifest.webmanifest',
      '/sw.js',
      '/favicon.png',
      '/icons/logo-128.png',
      '/icons/icon-192.png',
      '/icons/icon-512.png',
      '/icons/apple-touch-icon.png',
      '/og-card.png',
      '/robots.txt',
      '/sitemap.xml',
      '/screenshots/registration.png',
      '/screenshots/tables.png',
      '/screenshots/timer.png',
      '/screenshots/standings.png',
      '/screenshots/completed.png',
      '/screenshots/es/registration.png',
      '/screenshots/es/tables.png',
      '/screenshots/es/timer.png',
      '/screenshots/es/standings.png',
      '/screenshots/es/completed.png'
    ]) {
      const response = await page.request.get(assetPath);
      expect(response.status(), `Expected 200 for ${assetPath}`).toBe(200);
    }

      const manifestResp = await page.request.get('/manifest.webmanifest');
    const manifestJson = (await manifestResp.json()) as {
      id: string;
      name: string;
      lang: string;
      start_url: string;
      scope: string;
      display: string;
      icons: Array<{ sizes: string }>;
    };
    expect(manifestJson.id).toBe('./');
    expect(manifestJson.name).toBe('Domino Tournament Manager');
    expect(manifestJson.lang).toBe('es');
    expect(manifestJson.start_url).toBe('./app/');
    expect(manifestJson.scope).toBe('./');
    expect(manifestJson.display).toBe('standalone');
    expect(manifestJson.icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(manifestJson.icons.some((i) => i.sizes === '512x512')).toBe(true);

    // 3. Wait for root Service Worker registration & control under /app/
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    // Reload once online to guarantee active SW controller, then go 100% offline
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByText('Run your domino tournament in minutes')).toBeVisible();

      // Creating a tournament works completely offline from SW cache + localStorage + IndexedDB
      await page.getByPlaceholder('e.g. Saturday Club Cup').fill('Offline PWA Cup');
      await page.getByRole('button', { name: 'Create tournament' }).click();
      await expect(page.getByText('Offline PWA Cup')).toBeVisible();

      // Simulate localStorage eviction in browser -> IndexedDB mirror heals automatically on reload!
      await page.evaluate(() => {
        window.localStorage.removeItem('domino-tournament-manager::tournaments::v1');
      });
      await page.reload();
      await expect(page.getByText('Offline PWA Cup')).toBeVisible();

      // Also verify /app/?lang=es works offline cleanly
      await page.goto('/app/?lang=es');
      await expect(page.getByText('Organiza tu torneo de dominó en minutos')).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  });

  test('synchronizes creations and tombstone deletions live across two real Chromium tabs without overwriting or resurrecting records', async ({
    page,
    context
  }) => {
    await page.goto('/app/');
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

    const tabB = await context.newPage();
    try {
      await tabB.goto('/app/');

      // 1. Tab A creates "Tab A Open" and returns Home -> Tab B sees it automatically
      await page.getByPlaceholder('e.g. Saturday Club Cup').fill('Tab A Open');
      await page.getByRole('button', { name: 'Create tournament' }).click();
      await page.getByRole('button', { name: 'Back to home' }).click();
      await expect(tabB.getByText('Tab A Open')).toBeVisible();

      // 2. Tab B creates "Tab B Open" -> both tournaments persist in both tabs (no overwrite)
      await tabB.getByPlaceholder('e.g. Saturday Club Cup').fill('Tab B Open');
      await tabB.getByRole('button', { name: 'Create tournament' }).click();
      await tabB.getByRole('button', { name: 'Back to home' }).click();

      await expect(page.getByText('Tab A Open')).toBeVisible();
      await expect(page.getByText('Tab B Open')).toBeVisible();
      await expect(tabB.getByText('Tab A Open')).toBeVisible();
      await expect(tabB.getByText('Tab B Open')).toBeVisible();

      // 3. Tab B deletes "Tab A Open" -> disappears live in Tab A
      await tabB.getByRole('button', { name: 'Delete Tab A Open' }).click();
      await tabB.getByRole('button', { name: 'Yes, delete' }).click();
      await expect(tabB.getByText('Tab A Open')).toHaveCount(0);
      await expect(page.getByText('Tab A Open')).toHaveCount(0);
      await expect(page.getByText('Tab B Open')).toBeVisible();

      // 4. Simulate full localStorage eviction on Tab A -> IndexedDB heals "Tab B Open" and tombstone keeps "Tab A Open" deleted
      await page.evaluate(() => {
        window.localStorage.removeItem('domino-tournament-manager::tournaments::v1');
        window.localStorage.removeItem('domino-tournament-manager::tombstones::v1');
      });
      await page.reload();
      await expect(page.getByText('Tab B Open')).toBeVisible();
      await expect(page.getByText('Tab A Open')).toHaveCount(0);
    } finally {
      await tabB.close();
    }
  });
});
