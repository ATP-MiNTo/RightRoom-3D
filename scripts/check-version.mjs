// Version guard (see docs/features/versioning.md).
// Checks that VERSION is semver, every package.json matches it, and CHANGELOG.md has its heading.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

/**
 * Returns a list of problems.
 * `packageVersions` maps a package.json path (for messages) to its `version` field.
 */
export function checkVersion({ version, packageVersions, changelog }) {
  const problems = [];
  if (!SEMVER.test(version)) {
    problems.push(`VERSION: "${version}" is not a valid semver version (expected X.Y.Z)`);
    return problems;
  }
  for (const [file, v] of Object.entries(packageVersions)) {
    if (v !== version) {
      problems.push(
        `${file}: version is ${v === undefined ? 'missing' : `"${v}"`}, expected "${version}" (run pnpm version:sync)`,
      );
    }
  }
  const heading = new RegExp(`^## \\[${version.replace(/[.+]/g, '\\$&')}\\]`, 'm');
  if (!heading.test(changelog)) {
    problems.push(`CHANGELOG.md: no "## [${version}]" heading`);
  }
  return problems;
}

/** The package.json files of the root, apps/* and packages/*, relative to `root`. */
export function packageFiles(root) {
  const files = ['package.json'];
  for (const dir of ['apps', 'packages']) {
    const base = join(root, dir);
    if (!existsSync(base)) continue;
    for (const d of readdirSync(base, { withFileTypes: true })) {
      const rel = `${dir}/${d.name}/package.json`;
      if (d.isDirectory() && existsSync(join(root, rel))) files.push(rel);
    }
  }
  return files;
}

function main() {
  const root = resolve(import.meta.dirname, '..');
  const version = readFileSync(join(root, 'VERSION'), 'utf8').trim();
  const packageVersions = Object.fromEntries(
    packageFiles(root).map((f) => [f, JSON.parse(readFileSync(join(root, f), 'utf8')).version]),
  );
  const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  const problems = checkVersion({ version, packageVersions, changelog });
  if (problems.length > 0) {
    console.error(`version-check found ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(
    `version-check ok: ${version} in VERSION, CHANGELOG.md and ${Object.keys(packageVersions).length} package.json files`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
