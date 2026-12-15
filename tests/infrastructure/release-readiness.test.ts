import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APP_AUTHOR,
  APP_COPYRIGHT_YEAR,
  APP_VERSION
} from '../../src/infrastructure/app-metadata.js';

const repoRoot = path.resolve(import.meta.dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

describe('Release Readiness, Multi-page SEO, Landing Assets & Tauri Config (TDD)', () => {
  it('provides valid Windows .ico, macOS .icns, and PNG icon assets configured in tauri.conf.json pointing to app/index.html', () => {
    const icoPath = path.join(repoRoot, 'src-tauri/icons/icon.ico');
    expect(fs.existsSync(icoPath)).toBe(true);
    const icoBytes = fs.readFileSync(icoPath);
    expect(icoBytes.byteLength).toBeGreaterThan(256);
    expect(icoBytes[0]).toBe(0);
    expect(icoBytes[1]).toBe(0);
    expect(icoBytes[2]).toBe(1);
    expect(icoBytes[3]).toBe(0);

    for (const rel of [
      'public/favicon.png',
      'public/icons/logo-128.png',
      'public/screenshots/registration.png',
      'public/screenshots/tables.png',
      'public/screenshots/timer.png',
      'public/screenshots/standings.png',
      'public/screenshots/completed.png',
      'public/screenshots/es/registration.png',
      'public/screenshots/es/tables.png',
      'public/screenshots/es/timer.png',
      'public/screenshots/es/standings.png',
      'public/screenshots/es/completed.png',
      'src-tauri/icons/32x32.png',
      'src-tauri/icons/128x128.png',
      'src-tauri/icons/128x128@2x.png',
      'src-tauri/icons/icon.icns'
    ]) {
      const fullPath = path.join(repoRoot, rel);
      expect(fs.existsSync(fullPath), `${rel} must exist`).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(100);
    }

    const tauriConf = JSON.parse(readRepoFile('src-tauri/tauri.conf.json')) as {
      build?: { devUrl?: string; frontendDist?: string };
      app?: { windows?: Array<{ url?: string }> };
      bundle?: { targets?: string[]; icon?: string[] };
    };
    expect(tauriConf.build?.devUrl).toBe('http://127.0.0.1:1420/app/');
    expect(tauriConf.build?.frontendDist).toBe('../dist');
    expect(tauriConf.app?.windows?.[0]?.url).toBe('app/index.html');
    expect(tauriConf.bundle?.targets).toContain('nsis');
    expect(tauriConf.bundle?.icon).toContain('icons/icon.ico');
  });

  it('includes automated Windows NSIS installer workflow, organizer manual, and Google indexing guide', () => {
    const winWorkflowPath = path.join(repoRoot, '.github/workflows/build-windows.yml');
    expect(fs.existsSync(winWorkflowPath)).toBe(true);
    const winWorkflow = readRepoFile('.github/workflows/build-windows.yml');
    expect(winWorkflow).toContain('windows-latest');
    expect(winWorkflow).toContain('npm run tauri:build');
    expect(winWorkflow).toContain('cargo test --manifest-path src-tauri/Cargo.toml');

    const manual = readRepoFile('MANUAL_ORGANIZADOR.md');
    expect(manual).toContain('Por rondas');
    expect(manual).toContain('Clasificatoria');
    expect(manual).toContain('25 min');

    const seoGuide = readRepoFile('docs/GOOGLE_INDEXING.md');
    expect(seoGuide).toContain('Google Search Console');
    expect(seoGuide).toContain('https://villasana26enrique.github.io/domino-tournament-manager/');
    expect(seoGuide).toContain('sitemap.xml');

    const gaGuide = readRepoFile('docs/GOOGLE_ANALYTICS.md');
    expect(gaGuide).toContain('VITE_GA_MEASUREMENT_ID');
    expect(gaGuide).toContain('create_tournament_cta_click');
    expect(gaGuide).toContain('DebugView');

    const envExample = readRepoFile('.env.example');
    expect(envExample).toContain('VITE_GA_MEASUREMENT_ID=');

    const deployWorkflow = readRepoFile('.github/workflows/deploy-pages.yml');
    expect(deployWorkflow).toContain('VITE_GA_MEASUREMENT_ID');
    expect(deployWorkflow).toContain('vars.VITE_GA_MEASUREMENT_ID');
  });

  it('keeps Spanish-first landing, guides, /app/ entry, dark-default script, SEO metadata, hreflang, sitemap, and robots aligned', () => {
    const baseUrl = 'https://villasana26enrique.github.io/domino-tournament-manager/';
    const landingEs = readRepoFile('index.html');
    const guideEs = readRepoFile('guia/index.html');
    const landingEn = readRepoFile('en/index.html');
    const guideEn = readRepoFile('en/guide/index.html');
    const appHtml = readRepoFile('app/index.html');
    const robots = readRepoFile('public/robots.txt');
    const sitemap = readRepoFile('public/sitemap.xml');

    // Root index is Spanish default, keeps Search Console verification, standalone guard (bypassed with view=landing), and dark-mode bootstrap
    expect(landingEs).toContain('google-site-verification');
    expect(landingEs).toContain('display-mode: standalone');
    expect(landingEs).toContain('view=landing');
    expect(landingEs).toContain(
      '<title>Crear torneo de dominó con método suizo | Domino Tournament Manager</title>'
    );
    expect(landingEs).toContain(
      'Crea y organiza torneos de dominó gratis con método suizo, individual o por parejas'
    );
    expect(landingEs).toContain('hojas imprimibles');
    expect(landingEs).toContain('>Crea y organiza torneos de dominó<');
    expect(landingEs).toContain('método suizo o clasificatoria');
    expect(landingEs).toContain('class="club-landing');
    expect(landingEs).toContain('data-showcase-tab');
    expect(landingEs).toContain('id="que-es-metodo-suizo"');
    expect(landingEs).toContain('¿Qué es el método suizo en dominó?');
    expect(landingEs).toContain('Método suizo Individual');
    expect(landingEs).toContain('Sistema suizo por parejas');
    expect(landingEs).toContain('hojas de mesa');
    expect(landingEs).toContain('200');
    expect(landingEs).toContain('Instalable y funciona sin internet');
    expect(landingEs).toContain('./screenshots/es/timer.png');
    expect(landingEs).toContain('data-analytics-cta="create_tournament"');
    expect(landingEs).toContain('data-analytics-privacy-trigger');
    expect(landingEn).toContain(
      '<title>Create &amp; Organize Swiss System Domino Tournaments | Domino Tournament Manager</title>'
    );
    expect(landingEn).toContain(
      'Organize Swiss System domino tournaments, individual or fixed pairs.'
    );
    expect(landingEn).toContain('printable table sheets');
    expect(landingEn).toContain('>Create &amp; Organize Domino Tournaments<');
    expect(landingEn).toContain('Swiss System or knockout tournaments');
    expect(landingEn).toContain('class="club-landing');
    expect(landingEn).toContain('data-showcase-tab');
    expect(landingEn).toContain('id="what-is-swiss-system"');
    expect(landingEn).toContain('What is the Swiss System in Dominoes?');
    expect(landingEn).toContain('Individual Swiss');
    expect(landingEn).toContain('Swiss System for Fixed Pairs');
    expect(landingEn).toContain('table sheets');
    expect(landingEn).toContain('200');
    expect(landingEn).toContain('Installable &amp; Works Offline');
    expect(landingEn).toContain('data-analytics-cta="create_tournament"');
    expect(landingEn).toContain('data-analytics-privacy-trigger');

    // /app/ entry metadata should reflect Swiss System v1.2 positioning instead of stale Parejas Rotativas copy
    expect(appHtml).toMatch(/método suizo/i);
    expect(appHtml).not.toContain('Parejas Rotativas y Llaves');

    expect(guideEs).toContain('href="#parejas-rotativas"');
    expect(guideEs).toContain('id="parejas-rotativas"');
    expect(guideEs).toContain('href="#metodo-suizo-parejas"');
    expect(guideEs).toContain('id="metodo-suizo-parejas"');
    expect(guideEs).toContain('href="#metodo-suizo-individual"');
    expect(guideEs).toContain('id="metodo-suizo-individual"');
    expect(guideEs).toContain('href="#hojas-de-mesa"');
    expect(guideEs).toContain('id="hojas-de-mesa"');
    expect(guideEs).toContain('data-analytics-privacy-trigger');
    expect(guideEn).toContain('href="#rotating-pairs"');
    expect(guideEn).toContain('id="rotating-pairs"');
    expect(guideEn).toContain('href="#swiss-system-pairs"');
    expect(guideEn).toContain('id="swiss-system-pairs"');
    expect(guideEn).toContain('href="#individual-swiss-system"');
    expect(guideEn).toContain('id="individual-swiss-system"');
    expect(guideEn).toContain('href="#printable-table-sheets"');
    expect(guideEn).toContain('id="printable-table-sheets"');
    expect(guideEn).toContain('data-analytics-privacy-trigger');

    // Never claim unimplemented fixed-pairs elimination or official federation certifications
    for (const html of [landingEs, guideEs, landingEn, guideEn]) {
      expect(html).not.toMatch(
        /eliminatoria por parejas disponible|fixed-pairs elimination available|certificación oficial federativa|federation-certified/i
      );
    }

    const pageSpecs = [
      { html: landingEs, canonical: baseUrl, lang: 'es', hasHreflang: true },
      { html: guideEs, canonical: `${baseUrl}guia/`, lang: 'es', hasHreflang: true },
      { html: landingEn, canonical: `${baseUrl}en/`, lang: 'en', hasHreflang: true },
      { html: guideEn, canonical: `${baseUrl}en/guide/`, lang: 'en', hasHreflang: true },
      { html: appHtml, canonical: `${baseUrl}app/`, lang: 'es', hasHreflang: false }
    ];

    for (const spec of pageSpecs) {
      expect(spec.html).toMatch(new RegExp(`<html\\s+[^>]*lang="${spec.lang}"`));
      expect(spec.html).toContain('domino_tm_theme_v1');
      expect(spec.html).toContain('<meta name="robots" content="index, follow" />');
      expect(spec.html).toContain(`href="${spec.canonical}"`);
      expect(spec.html).toMatch(/<meta\s+property="og:title"/);
      expect(spec.html).toContain('<meta name="twitter:card" content="summary_large_image" />');
      expect(spec.html).toContain('<script type="application/ld+json">');
      expect(spec.html).not.toMatch(/\bHazte Pro\b|\bGet Pro\b|\$10\b/i);
      if (spec.hasHreflang) {
        expect(spec.html).toContain('hreflang="es"');
        expect(spec.html).toContain('hreflang="en"');
        expect(spec.html).toContain('hreflang="x-default"');
      }
    }

    // All images on landing pages must carry non-empty alt attributes
    for (const html of [landingEs, landingEn]) {
      const imgTags = html.match(/<img\b[^>]*>/g) ?? [];
      expect(imgTags.length).toBeGreaterThanOrEqual(6);
      for (const tag of imgTags) {
        expect(tag).toMatch(/\balt="[^"]+"/);
      }
    }

    // Robots + Sitemap include all 5 canonical URLs
    expect(robots).toContain(`${baseUrl}sitemap.xml`);
    for (const url of [
      baseUrl,
      `${baseUrl}guia/`,
      `${baseUrl}en/`,
      `${baseUrl}en/guide/`,
      `${baseUrl}app/`
    ]) {
      expect(sitemap).toContain(`<loc>${url}</loc>`);
    }
    expect(sitemap).toContain('<lastmod>');
  });

  it('ships a proprietary LICENSE, synchronized SemVer manifests/footers, and app metadata constants', () => {
    const licensePath = path.join(repoRoot, 'LICENSE');
    expect(fs.existsSync(licensePath)).toBe(true);
    const license = readRepoFile('LICENSE');
    expect(license).toContain('Copyright (c) 2026 Enrique Villasana');
    expect(license).toContain('All rights reserved');

    const pkg = JSON.parse(readRepoFile('package.json')) as { version?: string };
    const tauriConf = JSON.parse(readRepoFile('src-tauri/tauri.conf.json')) as {
      version?: string;
    };
    const cargoToml = readRepoFile('src-tauri/Cargo.toml');
    const cargoMatch = cargoToml.match(/^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m);

    expect(pkg.version).toBe('1.2.0');
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(tauriConf.version).toBe(pkg.version);
    expect(cargoMatch?.[1]).toBe(pkg.version);
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_COPYRIGHT_YEAR).toBe('2026');
    expect(APP_AUTHOR).toBe('Enrique Villasana');

    for (const footerHtml of ['index.html', 'en/index.html', 'guia/index.html', 'en/guide/index.html']) {
      expect(readRepoFile(footerHtml)).toContain(`Domino Tournament Manager · v${pkg.version} ·`);
    }
  });

  it('pins tauri crate, @tauri-apps/api, and @tauri-apps/cli to the same tilde major.minor version', () => {
    const cargoToml = readRepoFile('src-tauri/Cargo.toml');
    const tauriCrateMatch = cargoToml.match(/^tauri\s*=\s*\{\s*version\s*=\s*"([^"]+)"/m);
    expect(tauriCrateMatch).not.toBeNull();
    const crateVersionSpec = tauriCrateMatch?.[1] ?? '';
    const crateSemverMatch = crateVersionSpec.match(/^~(\d+)\.(\d+)\.\d+$/);
    expect(
      crateSemverMatch,
      `Cargo.toml tauri version "${crateVersionSpec}" must use tilde ~major.minor.patch pinning`
    ).not.toBeNull();
    const expectedMajorMinor = `${crateSemverMatch![1]}.${crateSemverMatch![2]}`;

    const pkg = JSON.parse(readRepoFile('package.json')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const apiSpec = pkg.dependencies?.['@tauri-apps/api'] ?? '';
    const cliSpec = pkg.devDependencies?.['@tauri-apps/cli'] ?? '';
    const packageSpecs: Array<[string, string]> = [
      ['@tauri-apps/api', apiSpec],
      ['@tauri-apps/cli', cliSpec]
    ];
    for (const [pkgName, spec] of packageSpecs) {
      const m = spec.match(/^~(\d+\.\d+)\.\d+$/);
      expect(m, `package.json ${pkgName} "${spec}" must be tilde-pinned`).not.toBeNull();
      expect(m![1]).toBe(expectedMajorMinor);
    }

    const lock = JSON.parse(readRepoFile('package-lock.json')) as {
      packages?: Record<string, { version?: string }>;
    };
    for (const lockKey of ['node_modules/@tauri-apps/api', 'node_modules/@tauri-apps/cli']) {
      const resolved = lock.packages?.[lockKey]?.version ?? '';
      expect(resolved.startsWith(`${expectedMajorMinor}.`), `${lockKey} resolved "${resolved}" must match ${expectedMajorMinor}.x`).toBe(
        true
      );
    }
  });
});
