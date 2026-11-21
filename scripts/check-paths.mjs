// Case-collision guard (see docs/features/testing.md).
// Fails when two tracked paths, or directory prefixes, differ only in case, or when two source
// files have module names (path without extension) that differ only in case: macOS and Windows
// file systems ignore case, so such a pair cannot be checked out side by side or imported safely.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const MODULE_EXT = /\.(d\.ts|tsx?|jsx?|mjs|cjs)$/;

/**
 * Returns the groups of paths that collide on a case-insensitive file system, each as
 * `{ rule, paths }` with the paths sorted.
 * - `path`: distinct paths equal once lowercased. Directory prefixes count too, so `Src/a.ts`
 *   and `src/b.ts` collide on `src`.
 * - `module`: files whose extension-less names are equal once lowercased but differ in case
 *   (`ShadowCache.tsx` and `shadowCache.ts`), so `./shadowCache` is ambiguous on macOS.
 *   Same-stem files with the same case (`foo.ts`, `foo.test.ts`, `Foo.tsx` and `Foo.ts`) are fine.
 */
export function findCaseCollisions(paths) {
  const byLower = new Map();
  const byStem = new Map();
  const add = (map, key, value) => {
    let set = map.get(key);
    if (!set) map.set(key, (set = new Set()));
    set.add(value);
  };
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const prefix = parts.slice(0, i).join('/');
      add(byLower, prefix.toLowerCase(), prefix);
    }
    if (MODULE_EXT.test(path)) {
      add(byStem, path.replace(MODULE_EXT, '').toLowerCase(), path);
    }
  }
  const groups = [];
  const seen = new Set();
  for (const set of byLower.values()) {
    if (set.size < 2) continue;
    const list = [...set].sort();
    seen.add(list.join('\0'));
    groups.push({ rule: 'path', paths: list });
  }
  for (const set of byStem.values()) {
    const stems = new Set([...set].map((f) => f.replace(MODULE_EXT, '')));
    if (stems.size < 2) continue;
    const list = [...set].sort();
    if (seen.has(list.join('\0'))) continue;
    groups.push({ rule: 'module', paths: list });
  }
  return groups.sort((x, y) => (x.paths[0] < y.paths[0] ? -1 : x.paths[0] > y.paths[0] ? 1 : 0));
}

function main() {
  const out = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const paths = out.split('\0').filter(Boolean);
  const groups = findCaseCollisions(paths);
  if (groups.length > 0) {
    console.error(`paths-check found ${groups.length} group(s) of paths that differ only in case:`);
    for (const g of groups) console.error(`  - [${g.rule}] ${g.paths.join('  |  ')}`);
    process.exit(1);
  }
  console.log(
    `paths-check ok: ${paths.length} tracked paths, none differ only in case, by path or by module name`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
