import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

interface CollectedHit {
  url: string;
  params: URLSearchParams;
}

const GTAG_STUB_BODY = `
(() => {
  const dl = (window.dataLayer = window.dataLayer || []);
  const state = {
    tid: 'G-TEST123456',
    page_location: undefined,
    page_path: undefined,
    page_referrer: undefined
  };

  function emitHit(eventName, params) {
    const qs = new URLSearchParams();
    qs.set('v', '2');
    qs.set('tid', String(params.send_to || state.tid));
    qs.set('en', String(eventName));
    qs.set('dl', String(params.page_location || state.page_location || window.location.href));
    if (params.page_path || state.page_path) {
      qs.set('dp', String(params.page_path || state.page_path));
    }
    const referrer = params.page_referrer !== undefined ? params.page_referrer : state.page_referrer;
    if (referrer !== undefined) {
      if (referrer) qs.set('dr', String(referrer));
    } else if (document.referrer) {
      qs.set('dr', document.referrer);
    }
    if (params.language) {
      qs.set('ep.language', String(params.language));
    }
    if (params.cta_language) {
      qs.set('ep.cta_language', String(params.cta_language));
    }
    if (params.cta_location) {
      qs.set('ep.cta_location', String(params.cta_location));
    }
    const url = 'https://www.google-analytics.com/g/collect?' + qs.toString();
    fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true }).catch(() => {});
  }

  function processEntry(entry) {
    if (Object.prototype.toString.call(entry) !== '[object Arguments]') {
      return;
    }
    const cmd = entry[0];
    if (cmd === 'js') {
      // Mirrors real Google Tag automatic container hit emitted upon js init
      emitHit('page_view', {});
      return;
    }
    if (cmd === 'set' && entry[1] && typeof entry[1] === 'object') {
      const p = entry[1];
      if (p.page_location !== undefined) state.page_location = p.page_location;
      if (p.page_path !== undefined) state.page_path = p.page_path;
      if (p.page_referrer !== undefined) state.page_referrer = p.page_referrer;
      return;
    }
    if (cmd === 'config') {
      state.tid = String(entry[1] || state.tid);
      const p = (entry[2] && typeof entry[2] === 'object') ? entry[2] : {};
      if (p.page_location !== undefined) state.page_location = p.page_location;
      if (p.page_path !== undefined) state.page_path = p.page_path;
      if (p.page_referrer !== undefined) state.page_referrer = p.page_referrer;
      // Mirrors real GA4 automatic event dispatched upon config
      emitHit('session_start', p);
      return;
    }
    if (cmd === 'event') {
      const eventName = String(entry[1] || '');
      const p = (entry[2] && typeof entry[2] === 'object') ? entry[2] : {};
      emitHit(eventName, p);
    }
  }

  for (const existing of dl) {
    processEntry(existing);
  }
  const origPush = dl.push.bind(dl);
  dl.push = function () {
    const res = origPush.apply(dl, arguments);
    for (let i = 0; i < arguments.length; i += 1) {
      processEntry(arguments[i]);
    }
    return res;
  };
})();
`;

async function installGaNetworkSpy(page: Page) {
  const scriptRequests: string[] = [];
  const collectHits: CollectedHit[] = [];

  await page.route('https://www.googletagmanager.com/gtag/js*', async (route) => {
    scriptRequests.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: GTAG_STUB_BODY
    });
  });

  await page.route('https://www.google-analytics.com/g/collect*', async (route) => {
    const reqUrl = route.request().url();
    const parsed = new URL(reqUrl);
    collectHits.push({ url: reqUrl, params: parsed.searchParams });
    await route.fulfill({ status: 204, body: '' });
  });

  return { scriptRequests, collectHits };
}

test.describe('GA4 Network Delivery & dl Sanitization (E2E — P1 & P2)', () => {
  let tmpBuildDir = '';
  let server: http.Server | null = null;
  let baseOrigin = '';

  test.beforeAll(async () => {
    tmpBuildDir = await fs.mkdtemp(path.join(os.tmpdir(), 'domino-ga-network-e2e-'));
    execFileSync('npx', ['vite', 'build', '--outDir', tmpBuildDir], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        VITE_GA_MEASUREMENT_ID: 'G-TEST123456'
      },
      stdio: 'pipe'
    });

    server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
        let relativePath = decodeURIComponent(reqUrl.pathname);
        if (relativePath === '/') relativePath = '/index.html';

        const resolvedPath = path.resolve(tmpBuildDir, `.${relativePath}`);
        if (!resolvedPath.startsWith(tmpBuildDir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        let filePath = resolvedPath;
        const stat = await fs.stat(filePath);
        if (stat.isDirectory()) {
          if (!reqUrl.pathname.endsWith('/')) {
            res.writeHead(301, { Location: `${reqUrl.pathname}/${reqUrl.search}` });
            res.end();
            return;
          }
          filePath = path.join(filePath, 'index.html');
        }

        const content = await fs.readFile(filePath);
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
        res.end(content);
      } catch {
        res.writeHead(404);
        res.end('Not Found');
      }
    });

    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral E2E server');
    }
    baseOrigin = `http://127.0.0.1:${addr.port}`;
  });

  test.afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    if (tmpBuildDir) {
      await fs.rm(tmpBuildDir, { recursive: true, force: true });
    }
  });

  test('P1: strips query strings and fragments from g/collect dl across session_start and page_view after consent', async ({
    page
  }) => {
    const { scriptRequests, collectHits } = await installGaNetworkSpy(page);

    await page.goto(`${baseOrigin}/app/?qa_marker=QA_Astra_sintetico#top`);
    await expect(page.locator('[data-analytics-consent-banner]')).toBeVisible();
    expect(scriptRequests).toHaveLength(0);
    expect(collectHits).toHaveLength(0);

    await page
      .locator('[data-analytics-consent-banner]')
      .getByRole('button', { name: /^(Accept|Aceptar)$/ })
      .click();

    await expect.poll(() => collectHits.length, { timeout: 5000 }).toBeGreaterThanOrEqual(2);

    const events = collectHits.map((hit) => hit.params.get('en'));
    expect(events).toContain('session_start');
    expect(events).toContain('page_view');

    for (const hit of collectHits) {
      const dl = hit.params.get('dl') ?? '';
      expect(dl).toBe(`${baseOrigin}/app/`);
      expect(dl).not.toContain('qa_marker');
      expect(dl).not.toContain('QA_Astra_sintetico');
      expect(dl).not.toContain('?');
      expect(dl).not.toContain('#');
    }
  });

  test('P2: dispatches create_tournament_cta_click to g/collect with clean dl before ES and EN navigation to /app/', async ({
    page
  }) => {
    const { collectHits } = await installGaNetworkSpy(page);

    // Spanish hero CTA
    await page.goto(`${baseOrigin}/?view=landing&qa_marker=QA_Astra_sintetico`);
    await page
      .locator('[data-analytics-consent-banner]')
      .getByRole('button', { name: /^(Accept|Aceptar)$/ })
      .click();
    await expect.poll(() => collectHits.some((h) => h.params.get('en') === 'page_view')).toBe(true);

    const beforeEsClick = collectHits.length;
    await page.locator('[data-analytics-cta="create_tournament"][data-cta-location="hero"]').click();
    await page.waitForURL(`${baseOrigin}/app/?lang=es`);

    await expect
      .poll(
        () =>
          collectHits
            .slice(beforeEsClick)
            .some((hit) => hit.params.get('en') === 'create_tournament_cta_click'),
        { timeout: 5000 }
      )
      .toBe(true);

    const esCtaHit = collectHits
      .slice(beforeEsClick)
      .find((hit) => hit.params.get('en') === 'create_tournament_cta_click');
    expect(esCtaHit, 'Expected outgoing g/collect request for ES CTA click').toBeDefined();
    expect(esCtaHit!.params.get('ep.cta_language')).toBe('es');
    expect(esCtaHit!.params.get('ep.cta_location')).toBe('hero');
    expect(esCtaHit!.params.get('dl')).toBe(`${baseOrigin}/`);
    expect(esCtaHit!.url).not.toContain('qa_marker');

    // English hero CTA
    await page.goto(`${baseOrigin}/en/?qa_marker=QA_Astra_sintetico`);
    await expect
      .poll(() =>
        collectHits.some(
          (h) => h.params.get('en') === 'page_view' && h.params.get('dl') === `${baseOrigin}/en/`
        )
      )
      .toBe(true);

    const beforeEnClick = collectHits.length;
    await page.locator('[data-analytics-cta="create_tournament"][data-cta-location="hero"]').click();
    await page.waitForURL(`${baseOrigin}/app/?lang=en`);

    await expect
      .poll(
        () =>
          collectHits
            .slice(beforeEnClick)
            .some((hit) => hit.params.get('en') === 'create_tournament_cta_click'),
        { timeout: 5000 }
      )
      .toBe(true);

    const enCtaHit = collectHits
      .slice(beforeEnClick)
      .find((hit) => hit.params.get('en') === 'create_tournament_cta_click');
    expect(enCtaHit, 'Expected outgoing g/collect request for EN CTA click').toBeDefined();
    expect(enCtaHit!.params.get('ep.cta_language')).toBe('en');
    expect(enCtaHit!.params.get('ep.cta_location')).toBe('hero');
    expect(enCtaHit!.params.get('dl')).toBe(`${baseOrigin}/en/`);
    expect(enCtaHit!.url).not.toContain('qa_marker');

    // Every captured hit across the whole flow must keep dl and dr free of query strings or fragments
    for (const hit of collectHits) {
      const dl = hit.params.get('dl') ?? '';
      const dr = hit.params.get('dr') ?? '';
      expect(dl).not.toContain('?');
      expect(dl).not.toContain('#');
      expect(dl).not.toContain('qa_marker');
      expect(dr).not.toContain('?');
      expect(dr).not.toContain('#');
      expect(dr).not.toContain('qa_marker');
    }
  });

  test('navigates promptly without blocking when gtag.js is blocked or unavailable', async ({
    page
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.route('https://www.googletagmanager.com/gtag/js*', (route) => route.abort());
    await page.route('https://www.google-analytics.com/g/collect*', (route) => route.abort());

    await page.goto(`${baseOrigin}/?view=landing`);
    await page
      .locator('[data-analytics-consent-banner]')
      .getByRole('button', { name: /^(Accept|Aceptar)$/ })
      .click();

    const startedAt = Date.now();
    await page.locator('[data-analytics-cta="create_tournament"][data-cta-location="hero"]').click();
    await page.waitForURL(`${baseOrigin}/app/?lang=es`, { timeout: 2000 });
    expect(Date.now() - startedAt).toBeLessThan(1500);
    expect(errors).toEqual([]);
  });
});
