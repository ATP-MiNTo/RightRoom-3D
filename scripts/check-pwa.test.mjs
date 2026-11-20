import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkManifest, checkServiceWorker, precachedUrls } from './check-pwa.mjs';

let dir;
const put = (name, text = '') => writeFileSync(join(dir, name), text);
const manifest = {
  name: 'Room Planner 3D',
  short_name: 'Room Planner',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#f4f5f7',
  theme_color: '#1f6feb',
  icons: [
    { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    { src: '/maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
const html = '<html><head><link rel="manifest" href="/manifest.webmanifest"></head></html>';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pwa-'));
  mkdirSync(join(dir, 'assets'));
  put('index.html', html);
  put('manifest.webmanifest', JSON.stringify(manifest));
  for (const i of manifest.icons) put(i.src.slice(1), 'png');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('checkManifest', () => {
  it('passes a complete manifest whose icons exist', () => {
    expect(checkManifest(dir)).toEqual([]);
  });

  it('reports a missing link, file, field, wrong value and missing icons', () => {
    put('index.html', '<html></html>');
    expect(checkManifest(dir)).toEqual([
      'index.html has no <link rel="manifest" href="/manifest.webmanifest">',
    ]);
    rmSync(join(dir, 'manifest.webmanifest'));
    expect(checkManifest(dir)).toContain('manifest.webmanifest is missing');
    put('index.html', html);
    put(
      'manifest.webmanifest',
      JSON.stringify({
        ...manifest,
        short_name: '',
        display: 'browser',
        icons: [manifest.icons[0]],
      }),
    );
    expect(checkManifest(dir)).toEqual([
      'manifest has no short_name',
      'manifest display is "browser", not "standalone"',
      'manifest has no 512x512 icon',
      'manifest has no maskable 512x512 icon',
    ]);
    rmSync(join(dir, 'pwa-192x192.png'));
    expect(checkManifest(dir)).toContain('manifest icon /pwa-192x192.png is missing');
  });

  it('does not count a maskable-only icon as the plain 512 icon', () => {
    put(
      'manifest.webmanifest',
      JSON.stringify({ ...manifest, icons: [manifest.icons[0], manifest.icons[2]] }),
    );
    expect(checkManifest(dir)).toEqual(['manifest has no 512x512 icon']);
  });

  it('reports a manifest that is not JSON', () => {
    put('manifest.webmanifest', '{');
    expect(checkManifest(dir)[0]).toMatch(/^manifest.webmanifest is not JSON/);
  });
});

describe('checkServiceWorker', () => {
  const sw = (urls) =>
    `define(["./workbox-1"],function(e){e.precacheAndRoute([${urls
      .map((u) => `{url:"${u}",revision:"1"}`)
      .join(',')}],{})});`;

  it('reads the precache list of a generated sw.js', () => {
    expect(precachedUrls(sw(['index.html', 'assets/a.js']))).toEqual(['index.html', 'assets/a.js']);
  });

  it('needs sw.js precaching index.html, the manifest and every asset in the production build', () => {
    put('assets/a.js');
    put('assets/m.wasm');
    expect(checkServiceWorker(dir, true)).toEqual(['sw.js is missing from the production build']);
    put('sw.js', sw(['index.html', 'manifest.webmanifest', 'assets/a.js']));
    expect(checkServiceWorker(dir, true)).toEqual(['sw.js does not precache: assets/m.wasm']);
    put('sw.js', sw(['index.html', 'manifest.webmanifest', 'assets/a.js', 'assets/m.wasm']));
    expect(checkServiceWorker(dir, true)).toEqual([]);
  });

  it('refuses a service worker or workbox runtime in the e2e build', () => {
    expect(checkServiceWorker(dir, false)).toEqual([]);
    put('sw.js', sw([]));
    put('workbox-abc.js');
    expect(checkServiceWorker(dir, false)).toEqual([
      'sw.js exists in the e2e build',
      'workbox runtime in the e2e build: workbox-abc.js',
    ]);
  });
});
