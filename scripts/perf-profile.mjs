// Unit-level timings of the open and edit paths on the reference project
// (docs/features/performance.md): parse, derive, commit, undo and revert, as medians.
//   node scripts/perf-profile.mjs   (pnpm perf:profile)
// It runs apps/web/src/test/perfProfile.test.ts with RP_PERF=1; the normal test run skips it.
import { spawnSync } from 'node:child_process';

const result = spawnSync(
  'pnpm',
  [
    'exec',
    'vitest',
    'run',
    '--project',
    'web',
    '--reporter=verbose',
    'apps/web/src/test/perfProfile.test.ts',
  ],
  { stdio: 'inherit', env: { ...process.env, RP_PERF: '1' }, shell: process.platform === 'win32' },
);
process.exit(result.status ?? 1);
