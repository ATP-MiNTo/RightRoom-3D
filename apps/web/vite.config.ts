import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The app version comes from the VERSION file at the repo root (see docs/features/versioning.md).
const version = readFileSync(new URL('../../VERSION', import.meta.url), 'utf8').trim();

// `vite build --mode e2e` (pnpm build:e2e) sets VITE_E2E to '1' so window.__RP_TEST__ is exposed
// for the Playwright suite (see src/app/testHooks.ts). A mode, not a shell variable, so it works
// on Windows too. Other modes keep any VITE_E2E from the environment, which is empty by default.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  build: { target: 'es2022', sourcemap: false },
  worker: { format: 'es' },
  define: {
    __APP_VERSION__: JSON.stringify(version),
    'import.meta.env.VITE_E2E': JSON.stringify(mode === 'e2e' ? '1' : (process.env.VITE_E2E ?? '')),
  },
}));
