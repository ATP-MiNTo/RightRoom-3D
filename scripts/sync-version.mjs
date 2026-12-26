// Copies VERSION into the `version` field of every package.json (root, apps/*, packages/*) and
// into the desktop crate in src-tauri/Cargo.toml and Cargo.lock.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CARGO_FILES, SEMVER, crateVersionLine, packageFiles } from './check-version.mjs';

/** `text` with the crate version replaced, or null when the crate is not in it. */
export function withCrateVersion(text, header, version) {
  const lines = text.split('\n');
  const i = crateVersionLine(lines, header);
  if (i === -1) return null;
  lines[i] = lines[i].replace(/"[^"]*"/, `"${version}"`);
  return lines.join('\n');
}

function main() {
  const root = resolve(import.meta.dirname, '..');
  const version = readFileSync(join(root, 'VERSION'), 'utf8').trim();
  if (!SEMVER.test(version)) {
    console.error(`VERSION: "${version}" is not a valid semver version`);
    process.exit(1);
  }
  for (const f of packageFiles(root)) {
    const path = join(root, f);
    const json = JSON.parse(readFileSync(path, 'utf8'));
    if (json.version === version) continue;
    json.version = version;
    writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
    console.log(`${f}: version set to ${version}`);
  }
  for (const [f, header] of Object.entries(CARGO_FILES)) {
    const path = join(root, f);
    const text = readFileSync(path, 'utf8');
    const next = withCrateVersion(text, header, version);
    if (next === null) {
      console.error(`${f}: the desktop crate is missing`);
      process.exit(1);
    }
    if (next === text) continue;
    writeFileSync(path, next);
    console.log(`${f}: version set to ${version}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
