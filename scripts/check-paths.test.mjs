import { describe, expect, it } from 'vitest';
import { findCaseCollisions } from './check-paths.mjs';

describe('findCaseCollisions', () => {
  it('returns nothing for distinct paths', () => {
    expect(findCaseCollisions(['a/b.ts', 'a/c.ts', 'd.md'])).toEqual([]);
  });

  it('groups files that differ only in case', () => {
    expect(findCaseCollisions(['src/Shadow.ts', 'src/shadow.ts', 'src/x.ts'])).toEqual([
      ['src/Shadow.ts', 'src/shadow.ts'],
    ]);
  });

  it('catches directories that differ only in case', () => {
    expect(findCaseCollisions(['Src/a.ts', 'src/b.ts'])).toEqual([['Src', 'src']]);
  });

  it('does not report the same path twice', () => {
    expect(findCaseCollisions(['a/b.ts', 'a/c.ts', 'a/b.ts'])).toEqual([]);
  });
});
