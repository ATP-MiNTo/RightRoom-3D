// Case-collision guard (see docs/features/testing.md).
// Fails when two tracked paths, or directory prefixes, differ only in case: macOS and Windows
// file systems ignore case, so such a pair cannot be checked out side by side.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/**
 * Returns the groups of distinct paths that are equal once lowercased, each group sorted.
 * Directory prefixes count too, so `Src/a.ts` and `src/b.ts` collide on `src`.
 */
export function findCaseCollisions(paths) {
  const byLower = new Map();
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const prefix = parts.slice(0, i).join('/');
      const key = prefix.toLowerCase();
      let set = byLower.get(key);
      if (!set) byLower.set(key, (set = new Set()));
      set.add(prefix);
    }
  }
  return [...byLower.values()]
    .filter((set) => set.size > 1)
    .map((set) => [...set].sort())
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

function main() {
  const out = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const paths = out.split('\0').filter(Boolean);
  const groups = findCaseCollisions(paths);
  if (groups.length > 0) {
    console.error(`paths-check found ${groups.length} group(s) of paths that differ only in case:`);
    for (const g of groups) console.error(`  - ${g.join('  |  ')}`);
    process.exit(1);
  }
  console.log(`paths-check ok: ${paths.length} tracked paths, none differ only in case`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
