// Copies VERSION into the `version` field of every package.json (root, apps/*, packages/*).
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SEMVER, packageFiles } from './check-version.mjs';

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
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
