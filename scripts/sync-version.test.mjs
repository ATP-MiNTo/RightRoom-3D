import { describe, expect, it } from 'vitest';
import { crateVersion } from './check-version.mjs';
import { withCrateVersion } from './sync-version.mjs';

describe('withCrateVersion', () => {
  const lock =
    '[[package]]\r\nname = "other"\r\nversion = "1.0.0"\r\n\r\n' +
    '[[package]]\r\nname = "rightroom-desktop"\r\nversion = "1.0.0"\r\ndependencies = []\r\n';

  it('changes only the crate version and keeps the line endings', () => {
    const next = withCrateVersion(lock, '[[package]]', '1.1.0');
    expect(crateVersion(next, '[[package]]')).toBe('1.1.0');
    expect(next).toBe(
      lock.replace(
        'name = "rightroom-desktop"\r\nversion = "1.0.0"',
        'name = "rightroom-desktop"\r\nversion = "1.1.0"',
      ),
    );
  });
  it('returns null when the crate is missing', () => {
    expect(withCrateVersion('[package]\nname = "x"\n', '[package]', '1.0.0')).toBeNull();
  });
});
