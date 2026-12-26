import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assetUrl,
  changelogEntries,
  notesFor,
  releaseNotesFor,
  run,
  versionOfTag,
} from './release-manifest.mjs';

const changelog = [
  '# Changelog',
  '',
  '## [Unreleased]',
  '',
  '- not released',
  '',
  '## [1.1.0] - 2027-01-02',
  '',
  '- second',
  '',
  '## [1.0.0] - 2027-01-01',
  '',
  '- first',
  '',
].join('\r\n');

describe('release-manifest', () => {
  it('leaves the Unreleased section out', () => {
    expect(changelogEntries(changelog).map((e) => e.version)).toEqual(['1.1.0', '1.0.0']);
    expect(notesFor(changelog)).not.toContain('not released');
    expect(notesFor(changelog, 1)).toBe('## [1.1.0] - 2027-01-02\n\n- second\n');
    expect(releaseNotesFor(changelog, '1.0.0')).toBe('## [1.0.0] - 2027-01-01\n\n- first\n');
    expect(() => releaseNotesFor(changelog, '2.0.0')).toThrow(/no entry/);
  });

  it('accepts only the tag of VERSION', () => {
    expect(versionOfTag('v1.0.0', '1.0.0')).toBe('1.0.0');
    expect(() => versionOfTag('v1.0.1', '1.0.0')).toThrow(/does not equal/);
    expect(() => versionOfTag('1.0.0', '1.0.0')).toThrow(/not vX.Y.Z/);
  });

  it('points at this repository and replaces spaces in names', () => {
    expect(assetUrl('v1.0.0', 'RightRoom 3D.app.tar.gz')).toBe(
      'https://github.com/ATP-MiNTo/RightRoom-3D/releases/download/v1.0.0/RightRoom-3D.app.tar.gz',
    );
  });

  describe('run', () => {
    let dir;
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const bundles = () => {
      dir = mkdtempSync(join(tmpdir(), 'rightroom-release-'));
      const windows = join(dir, 'windows', 'nsis');
      const macos = join(dir, 'macos', 'macos');
      mkdirSync(windows, { recursive: true });
      mkdirSync(macos, { recursive: true });
      writeFileSync(join(windows, 'RightRoom 3D_x64-setup.exe'), 'exe');
      writeFileSync(join(windows, 'RightRoom 3D_x64-setup.exe.sig'), 'win-signature\n');
      writeFileSync(join(macos, 'RightRoom 3D.app.tar.gz'), 'app');
      writeFileSync(join(macos, 'RightRoom 3D.app.tar.gz.sig'), 'mac-signature\n');
      return {
        tag: `v${readFileSync(resolve(import.meta.dirname, '..', 'VERSION'), 'utf8').trim()}`,
        windows: join(dir, 'windows'),
        macos: join(dir, 'macos'),
        out: join(dir, 'out'),
        notes: join(dir, 'notes.md'),
      };
    };

    it('writes latest.json with both platforms', () => {
      const options = bundles();
      const result = run(options);
      const manifest = JSON.parse(readFileSync(join(options.out, 'latest.json'), 'utf8'));
      expect(manifest.version).toBe(result.version);
      expect(manifest.platforms['windows-x86_64'].signature).toBe('win-signature');
      expect(manifest.platforms['darwin-aarch64'].url).toMatch(/RightRoom-3D\.app\.tar\.gz$/);
      expect(result.assets).toContain('RightRoom-3D_x64-setup.exe');
    });

    it('fails without a signature', () => {
      const options = bundles();
      rmSync(join(options.macos, 'macos', 'RightRoom 3D.app.tar.gz.sig'));
      expect(() => run(options)).toThrow(/no \.sig/);
    });
  });
});
