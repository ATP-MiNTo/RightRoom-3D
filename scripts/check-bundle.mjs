// Fails the build when the entry chunk is over 800 KB gzipped (TECH_SPEC, CI step 4), or when
// the production bundle contains the e2e test hooks.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const LIMIT = 800 * 1000;
/** The global the e2e build installs (apps/web/src/app/testHooks.ts); it must not ship. */
export const TEST_HOOK_MARKER = '__RP_TEST__';

/** Names of the .js files in `dir` that mention the test hook global. */
export function findTestHooks(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.js'))
    .sort()
    .filter((f) => readFileSync(join(dir, f), 'utf8').includes(TEST_HOOK_MARKER));
}

function main() {
  const dir = join(import.meta.dirname, '..', 'apps', 'web', 'dist', 'assets');

  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  const gz = (f) => gzipSync(readFileSync(join(dir, f))).length;
  const kb = (n) => `${(n / 1000).toFixed(1)} kB`;

  const entries = files.filter((f) => /^index-.*\.js$/.test(f));
  if (entries.length !== 1) {
    console.error(
      `Expected exactly one entry chunk (index-*.js) in ${dir}, found ${entries.length}`,
    );
    process.exit(1);
  }
  const entry = entries[0];
  const entrySize = gz(entry);
  const total = files.reduce((s, f) => s + gz(f), 0);
  console.log(`entry ${entry}: ${kb(entrySize)} gzipped (limit ${kb(LIMIT)})`);
  console.log(
    `all JS: ${kb(total)} gzipped in ${files.length} files, ${kb(files.reduce((s, f) => s + statSync(join(dir, f)).size, 0))} raw`,
  );
  const hooks = findTestHooks(dir);
  if (hooks.length > 0) {
    console.error(
      `${TEST_HOOK_MARKER} found in ${hooks.join(', ')}: the production build contains the e2e test hooks. Build with \`pnpm build\`, not \`pnpm build:e2e\`.`,
    );
    process.exit(1);
  }
  if (entrySize > LIMIT) {
    console.error('Main bundle is over the limit.');
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
