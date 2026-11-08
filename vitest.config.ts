import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'packages',
          include: ['packages/*/src/**/*.test.ts', 'scripts/*.test.mjs'],
          environment: 'node',
        },
      },
      {
        extends: './apps/web/vite.config.ts',
        test: {
          name: 'web',
          include: ['apps/web/src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['apps/web/src/test/setup.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: [
        'packages/geometry/src/**',
        'packages/units/src/**',
        'packages/schema/src/**',
        'packages/calibration/src/**',
      ],
      exclude: ['**/*.test.ts', '**/index.ts'],
      reporter: ['text-summary', 'text', 'lcov'],
      thresholds: {
        lines: 90,
        'packages/geometry/src/**': { lines: 90 },
        'packages/schema/src/**': { lines: 90 },
        'packages/units/src/**': { lines: 90 },
        'packages/calibration/src/**': { lines: 90 },
      },
    },
  },
});
