import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// The app version comes from the VERSION file at the repo root (see docs/features/versioning.md).
const version = readFileSync(new URL('../../VERSION', import.meta.url), 'utf8').trim();

// `vite build --mode e2e` (pnpm build:e2e) sets VITE_E2E to '1' so window.__RP_TEST__ is exposed
// for the Playwright suite (see src/app/testHooks.ts). A mode, not a shell variable, so it works
// on Windows too. Other modes keep any VITE_E2E from the environment, which is empty by default.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    // Offline install (docs/features/offline-install.md). Only the production build gets a
    // service worker: dev, the e2e build (deterministic Playwright runs) and Vitest do not.
    VitePWA({
      disable: mode === 'e2e' || mode === 'test',
      registerType: 'prompt',
      // src/app/pwa.ts registers it through virtual:pwa-register, loaded lazily after start-up
      injectRegister: false,
      devOptions: { enabled: false },
      // the manifest is public/manifest.webmanifest, linked from index.html, so every build and
      // the dev server serve the same file; the plugin does not generate or inject one
      manifest: false,
      workbox: {
        // Every build file, the lazy 3D, maker, decoder and worker chunks and the .wasm files
        // included, so the whole app works offline after the first load.
        globPatterns: ['**/*.{js,css,html,wasm,svg,png,ico,webmanifest}', 'assets/**/*'],
        // _headers is Cloudflare Pages config, not a page asset
        globIgnores: ['**/_headers'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // the first install takes control of the open page so it works offline at once; an
        // update still waits for the user's Reload (no skipWaiting)
        clientsClaim: true,
        skipWaiting: false,
        // no runtime caching: the app makes no cross-origin requests
        runtimeCaching: [],
      },
    }),
  ],
  build: { target: 'es2022', sourcemap: false },
  worker: { format: 'es' },
  define: {
    __APP_VERSION__: JSON.stringify(version),
    'import.meta.env.VITE_E2E': JSON.stringify(mode === 'e2e' ? '1' : (process.env.VITE_E2E ?? '')),
  },
}));
