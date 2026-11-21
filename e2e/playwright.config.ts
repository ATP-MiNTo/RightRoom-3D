import { defineConfig } from '@playwright/test';

const launchOptions = {
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
};

// Specs that check no rendering (plan, UI and store state only). The `app-lite` project runs
// them at quality level 1 (no effect composer, small basic shadows, half pixel ratio), which
// makes every frame much cheaper on SwiftShader. Every other spec runs at the default level 3 in
// `app`, so a new spec falls into `app` unless it is listed here. Only add a spec that never
// reads pixels, lighting, render stats or shadows; a spec that sets its own level with
// addInitScript still wins over this default.
export const LITE_SPECS = [
  'cabinet-resize',
  'helpers-off',
  'history-menu',
  'history-panel',
  'items-tab',
  'layout-modes',
  'length-mode',
  'library-polish',
  'linked-library',
  'materials',
  'notch',
  'object-lean',
  'persistence',
  'plan-cursor',
  'plan-footprints',
  'property-hints',
  'room-select',
  'room-shell',
  'roomplan',
  'shared-wall',
  'sofa-import',
  'storage-health',
  'trim-sizes',
  'wall-grow',
  'wall-snapping',
].map((name) => `${name}.spec.ts`);

// Browsers come from PLAYWRIGHT_BROWSERS_PATH; CI installs Chromium before this runs.
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: 0,
  reporter: [['list']],
  use: {
    browserName: 'chromium',
    viewport: { width: 1600, height: 900 },
    launchOptions,
  },
  projects: [
    {
      // Listed first so that `--shard` (which cuts the ordered list into equal runs) hands the
      // cheap lite specs to the first shards and the heavy ones to the rest.
      // The specs in LITE_SPECS, with quality level 1 stored before the app starts.
      name: 'app-lite',
      testMatch: LITE_SPECS,
      use: {
        baseURL: 'http://localhost:4173',
        serviceWorkers: 'block',
        storageState: {
          cookies: [],
          origins: [
            {
              origin: 'http://localhost:4173',
              localStorage: [{ name: 'rp.quality', value: '1' }],
            },
          ],
        },
      },
    },
    {
      // Every spec but offline and the lite list, at the default quality level: the e2e build
      // (test hooks, no service worker) on port 4173. Service workers stay blocked so runs are
      // deterministic.
      name: 'app',
      testIgnore: ['offline.spec.ts', ...LITE_SPECS],
      use: { baseURL: 'http://localhost:4173', serviceWorkers: 'block' },
    },
    {
      // The offline install spec: a normal production build (service worker, no test hooks)
      // built into apps/web/dist-pwa and served on port 4174.
      name: 'offline',
      testMatch: 'offline.spec.ts',
      use: { baseURL: 'http://localhost:4174', serviceWorkers: 'allow' },
    },
  ],
  webServer: [
    {
      command: 'pnpm -F web preview',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'pnpm -F web build:pwa && pnpm -F web preview:pwa',
      url: 'http://localhost:4174',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
