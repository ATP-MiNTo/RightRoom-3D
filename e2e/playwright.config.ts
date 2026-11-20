import { defineConfig } from '@playwright/test';

const launchOptions = {
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
};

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
      // Every spec but offline: the e2e build (test hooks, no service worker) on port 4173.
      // Service workers stay blocked so runs are deterministic.
      name: 'app',
      testIgnore: 'offline.spec.ts',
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
