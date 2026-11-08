// Fails the build when the start-up JS (the entry chunk plus every chunk index.html loads with it) is
// over 800 KB gzipped (TECH_SPEC, CI step 4), or when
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

/**
 * Names of the js files `index.html` loads at start-up: the module script and the modulepreload
 * links. Lazy chunks (imported on demand) are not in the page, so they are not counted.
 */
export function startupChunks(distDir) {
  const html = readFileSync(join(distDir, 'index.html'), 'utf8');
  const files = [];
  const add = (href) => {
    const m = /\/assets\/([^"'?#]+\.js)$/.exec(href);
    if (m && !files.includes(m[1])) files.push(m[1]);
  };
  for (const tag of html.match(/<(script|link)\b[^>]*>/g) ?? []) {
    const href = /\b(?:src|href)=["']([^"']+)["']/.exec(tag)?.[1];
    if (!href) continue;
    if (/^<script\b/.test(tag) && /type=["']module["']/.test(tag)) add(href);
    else if (/rel=["']modulepreload["']/.test(tag)) add(href);
  }
  if (!files.some((f) => /^index-.*\.js$/.test(f)))
    throw new Error(`No entry script (assets/index-*.js) in ${join(distDir, 'index.html')}`);
  return files;
}

/** Gzipped size of each start-up chunk and their total. */
export function startupSize(distDir) {
  const files = startupChunks(distDir);
  const sizes = files.map((f) => gzipSync(readFileSync(join(distDir, 'assets', f))).length);
  return { files, sizes, total: sizes.reduce((a, b) => a + b, 0) };
}

function main() {
  const dir = join(import.meta.dirname, '..', 'apps', 'web', 'dist', 'assets');

  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  const gz = (f) => gzipSync(readFileSync(join(dir, f))).length;
  const kb = (n) => `${(n / 1000).toFixed(1)} kB`;

  const start = startupSize(join(dir, '..'));
  const entry = start.files.find((f) => /^index-.*\.js$/.test(f));
  const entrySize = start.total;
  const total = files.reduce((s, f) => s + gz(f), 0);
  console.log(
    `start-up ${kb(entrySize)} gzipped (limit ${kb(LIMIT)}): ${start.files
      .map((f, i) => `${f} ${kb(start.sizes[i])}`)
      .join(', ')}`,
  );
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
    console.error(`Start-up JS (${entry} and its preloaded chunks) is over the limit.`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
