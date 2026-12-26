import { describe, expect, it } from 'vitest';
import { checkVersion, crateVersion } from './check-version.mjs';

const ok = {
  version: '1.2.3',
  packageVersions: { 'package.json': '1.2.3', 'apps/web/package.json': '1.2.3' },
  changelog: '# Changelog\n\n## [Unreleased]\n\n## [1.2.3] - 2026-01-01\n',
};

describe('checkVersion', () => {
  it('accepts a consistent version', () => {
    expect(checkVersion(ok)).toEqual([]);
  });
  it('rejects a VERSION that is not semver', () => {
    for (const version of ['1.2', 'v1.2.3', '01.2.3', '']) {
      expect(checkVersion({ ...ok, version })[0]).toMatch(/not a valid semver/);
    }
  });
  it('reports each package.json that differs or has no version', () => {
    const problems = checkVersion({
      ...ok,
      packageVersions: { 'package.json': '1.2.2', 'apps/web/package.json': undefined },
    });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/package\.json: version is "1\.2\.2"/);
    expect(problems[1]).toMatch(/missing/);
  });
  it('requires a changelog heading for the version', () => {
    const problems = checkVersion({ ...ok, changelog: '## [Unreleased]\n## [1.2.30] - x\n' });
    expect(problems).toEqual(['CHANGELOG.md: no "## [1.2.3]" heading']);
  });
});

describe('crateVersion', () => {
  const lock = [
    '[[package]]',
    'name = "other"',
    'version = "9.9.9"',
    '',
    '[[package]]',
    'name = "rightroom-desktop"',
    'version = "1.2.3"',
  ].join('\r\n');

  it('reads the crate from the lockfile, not its neighbours', () => {
    expect(crateVersion(lock, '[[package]]')).toBe('1.2.3');
  });
  it('reads [package] of the manifest and ignores dependency versions', () => {
    const toml =
      '[package]\nname = "rightroom-desktop"\nversion = "1.2.3"\n[dependencies.x]\nversion = "2"\n';
    expect(crateVersion(toml, '[package]')).toBe('1.2.3');
  });
  it('is undefined when the crate is not there', () => {
    expect(crateVersion('[package]\nname = "x"\nversion = "1.0.0"\n', '[package]')).toBeUndefined();
  });
});
