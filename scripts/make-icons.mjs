// Rasterises the app icons in apps/web/public from their SVG sources with the Playwright
// Chromium already on the machine (no `playwright install`). Run by hand after changing an SVG:
//   node scripts/make-icons.mjs
// The PNGs it writes are committed; the build only copies them. See docs/features/offline-install.md.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const PUBLIC = join(import.meta.dirname, '..', 'apps', 'web', 'public');

/** Each PNG with its size in px and its SVG source. */
export const ICONS = [
  { file: 'pwa-192x192.png', size: 192, source: 'favicon.svg' },
  { file: 'pwa-512x512.png', size: 512, source: 'favicon.svg' },
  { file: 'maskable-512x512.png', size: 512, source: 'icon-maskable.svg' },
  // iOS rounds the corners itself and shows transparency as black, so it gets the full-bleed art
  { file: 'apple-touch-icon-180x180.png', size: 180, source: 'icon-maskable.svg' },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const { file, size, source } of ICONS) {
    const svg = readFileSync(join(PUBLIC, source), 'utf8');
    const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}img{display:block}</style>` +
        `<img src="${src}" width="${size}" height="${size}">`,
    );
    await page.locator('img').evaluate((img) => img.decode());
    await page.screenshot({ path: join(PUBLIC, file), omitBackground: true });
    console.log(`${file} ${size}x${size} from ${source}`);
  }
} finally {
  await browser.close();
}
