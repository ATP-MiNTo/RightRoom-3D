import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// VITE_E2E=1 exposes window.__RP_TEST__ for the Playwright suite (see src/app/testHooks.ts).
export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022', sourcemap: false },
  worker: { format: 'es' },
});
