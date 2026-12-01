#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;
const nextVersion = process.argv[2]?.trim() ?? '';

if (!SEMVER_PATTERN.test(nextVersion)) {
  console.error('Usage: npm run version:set -- <major.minor.patch> (e.g. 1.1.0)');
  process.exit(1);
}

/**
 * Replace a single expected pattern in a repo-relative UTF-8 text file.
 */
function updateTextFile(relPath, pattern, buildReplacement) {
  const fullPath = path.join(repoRoot, relPath);
  const content = fs.readFileSync(fullPath, 'utf8');
  if (!pattern.test(content)) {
    throw new Error(`Expected version pattern not found in ${relPath}`);
  }
  const updated = content.replace(pattern, buildReplacement);
  fs.writeFileSync(fullPath, updated, 'utf8');
}

// 1. package.json
const pkgPath = path.join(repoRoot, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

// 2. package-lock.json
const lockPath = path.join(repoRoot, 'package-lock.json');
if (fs.existsSync(lockPath)) {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  lock.version = nextVersion;
  if (lock.packages && lock.packages['']) {
    lock.packages[''].version = nextVersion;
  }
  fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
}

// 3. src-tauri/tauri.conf.json
const tauriConfPath = path.join(repoRoot, 'src-tauri/tauri.conf.json');
const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
tauriConf.version = nextVersion;
fs.writeFileSync(tauriConfPath, `${JSON.stringify(tauriConf, null, 2)}\n`, 'utf8');

// 4. src-tauri/Cargo.toml ([package] section only)
updateTextFile(
  'src-tauri/Cargo.toml',
  /^(\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m,
  `$1${nextVersion}$3`
);

// 5. src/infrastructure/app-metadata.ts
updateTextFile(
  'src/infrastructure/app-metadata.ts',
  /^(export const APP_VERSION = ')([^']+)(';)/m,
  `$1${nextVersion}$3`
);

// 6. Static landing & guide footers
const footerFiles = ['index.html', 'en/index.html', 'guia/index.html', 'en/guide/index.html'];
for (const relPath of footerFiles) {
  updateTextFile(
    relPath,
    /Domino Tournament Manager · v\d+\.\d+\.\d+ ·/,
    `Domino Tournament Manager · v${nextVersion} ·`
  );
}

console.log(`Synchronized app version to ${nextVersion} across manifests, metadata, and footers.`);
