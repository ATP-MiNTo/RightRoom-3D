// Fails the build when the entry chunk is over 800 KB gzipped (TECH_SPEC, CI step 4).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const LIMIT = 800 * 1000;
const dir = join(import.meta.dirname, '..', 'apps', 'web', 'dist', 'assets');

const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
const gz = (f) => gzipSync(readFileSync(join(dir, f))).length;
const kb = (n) => `${(n / 1000).toFixed(1)} kB`;

const entries = files.filter((f) => /^index-.*\.js$/.test(f));
if (entries.length !== 1) {
  console.error(`Expected exactly one entry chunk (index-*.js) in ${dir}, found ${entries.length}`);
  process.exit(1);
}
const entry = entries[0];
const entrySize = gz(entry);
const total = files.reduce((s, f) => s + gz(f), 0);
console.log(`entry ${entry}: ${kb(entrySize)} gzipped (limit ${kb(LIMIT)})`);
console.log(
  `all JS: ${kb(total)} gzipped in ${files.length} files, ${kb(files.reduce((s, f) => s + statSync(join(dir, f)).size, 0))} raw`,
);
if (entrySize > LIMIT) {
  console.error('Main bundle is over the limit.');
  process.exit(1);
}
