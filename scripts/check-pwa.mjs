// Checks the offline install pieces in apps/web/dist (docs/features/offline-install.md):
// the web manifest and its icons in every build, and the service worker only where it belongs.
//   node scripts/check-pwa.mjs        after `pnpm build`: sw.js exists and precaches every file
//   node scripts/check-pwa.mjs --e2e  after `pnpm build:e2e`: no service worker at all
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Fields the manifest must have, with the exact value where one is required. */
export const REQUIRED_MANIFEST = {
  name: 'Room Planner 3D',
  short_name: null,
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#f4f5f7',
  theme_color: '#1f6feb',
};

/** Every file under `dir`, as `/`-separated paths relative to it. */
function walk(dir, base = dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory()
      ? walk(path, base)
      : [relative(base, path).split(sep).join('/')];
  });
}

/** The URLs a generated Workbox sw.js precaches. */
export function precachedUrls(swSource) {
  return [...swSource.matchAll(/\burl:\s*["']([^"']+)["']/g)].map((m) => m[1]);
}

/** Problems with the manifest in `distDir`, or none. */
export function checkManifest(distDir) {
  const errors = [];
  const html = readFileSync(join(distDir, 'index.html'), 'utf8');
  if (!/<link\b[^>]*rel=["']manifest["'][^>]*href=["']\/manifest\.webmanifest["']/.test(html))
    errors.push('index.html has no <link rel="manifest" href="/manifest.webmanifest">');
  const path = join(distDir, 'manifest.webmanifest');
  if (!existsSync(path)) return [...errors, 'manifest.webmanifest is missing'];
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    return [...errors, `manifest.webmanifest is not JSON: ${e.message}`];
  }
  for (const [key, want] of Object.entries(REQUIRED_MANIFEST)) {
    const got = manifest[key];
    if (typeof got !== 'string' || got === '') errors.push(`manifest has no ${key}`);
    else if (want !== null && got !== want)
      errors.push(`manifest ${key} is "${got}", not "${want}"`);
  }
  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  const has = (size, purpose) =>
    icons.some(
      (i) =>
        String(i.sizes).split(/\s+/).includes(size) &&
        String(i.purpose ?? 'any')
          .split(/\s+/)
          .includes(purpose),
    );
  if (!has('192x192', 'any')) errors.push('manifest has no 192x192 icon');
  if (!has('512x512', 'any')) errors.push('manifest has no 512x512 icon');
  if (!has('512x512', 'maskable')) errors.push('manifest has no maskable 512x512 icon');
  for (const icon of icons) {
    const file = String(icon.src ?? '').replace(/^\//, '');
    if (!file || !existsSync(join(distDir, file)))
      errors.push(`manifest icon ${icon.src} is missing`);
  }
  return errors;
}

/**
 * Problems with the service worker in `distDir`: with `expectWorker`, sw.js must exist and
 * precache index.html and every file under assets/ (the lazy 3D, maker, decoder, worker and wasm
 * files too); without it (the e2e build), there must be no sw.js and no workbox runtime.
 */
export function checkServiceWorker(distDir, expectWorker) {
  const sw = join(distDir, 'sw.js');
  const workbox = readdirSync(distDir).filter((f) => /^workbox-.*\.js$/.test(f));
  if (!expectWorker) {
    const errors = [];
    if (existsSync(sw)) errors.push('sw.js exists in the e2e build');
    if (workbox.length) errors.push(`workbox runtime in the e2e build: ${workbox.join(', ')}`);
    return errors;
  }
  if (!existsSync(sw)) return ['sw.js is missing from the production build'];
  const urls = new Set(precachedUrls(readFileSync(sw, 'utf8')));
  const assets = existsSync(join(distDir, 'assets')) ? walk(join(distDir, 'assets')) : [];
  const missing = [
    'index.html',
    'manifest.webmanifest',
    ...assets.map((f) => `assets/${f}`),
  ].filter((f) => !urls.has(f));
  return missing.length ? [`sw.js does not precache: ${missing.join(', ')}`] : [];
}

function main() {
  const e2e = process.argv.includes('--e2e');
  const dist = join(import.meta.dirname, '..', 'apps', 'web', 'dist');
  const errors = [...checkManifest(dist), ...checkServiceWorker(dist, !e2e)];
  if (errors.length) {
    for (const e of errors) console.error(e);
    console.error(
      e2e
        ? 'Run this after `pnpm build:e2e`.'
        : 'Run this after `pnpm build` (not `pnpm build:e2e`).',
    );
    process.exit(1);
  }
  console.log(
    e2e
      ? 'pwa: manifest and icons ok, no service worker in the e2e build'
      : `pwa: manifest and icons ok, sw.js precaches ${precachedUrls(readFileSync(join(dist, 'sw.js'), 'utf8')).length} files`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
