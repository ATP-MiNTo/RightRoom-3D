import { describe, expect, it } from 'vitest';
import { findCaseCollisions } from './check-paths.mjs';

describe('findCaseCollisions', () => {
  it('returns nothing for distinct paths', () => {
    expect(findCaseCollisions(['a/b.ts', 'a/c.ts', 'd.md'])).toEqual([]);
  });

  it('groups files that differ only in case under the path rule', () => {
    expect(findCaseCollisions(['src/Shadow.ts', 'src/shadow.ts', 'src/x.ts'])).toEqual([
      { rule: 'path', paths: ['src/Shadow.ts', 'src/shadow.ts'] },
    ]);
  });

  it('catches directories that differ only in case', () => {
    expect(findCaseCollisions(['Src/a.ts', 'src/b.ts'])).toEqual([
      { rule: 'path', paths: ['Src', 'src'] },
    ]);
  });

  it('does not report the same path twice', () => {
    expect(findCaseCollisions(['a/b.ts', 'a/c.ts', 'a/b.ts'])).toEqual([]);
  });

  it('catches the original pair under the module rule', () => {
    expect(
      findCaseCollisions(['v/ShadowCache.tsx', 'v/shadowCache.ts', 'v/shadowCache.test.ts']),
    ).toEqual([{ rule: 'module', paths: ['v/ShadowCache.tsx', 'v/shadowCache.ts'] }]);
  });

  it('strips .d.ts, .mjs and .cjs too', () => {
    expect(findCaseCollisions(['a/Foo.d.ts', 'a/foo.js'])).toHaveLength(1);
    expect(findCaseCollisions(['a/Foo.mjs', 'a/foo.cjs'])).toHaveLength(1);
  });

  it('does not flag same-stem files that match in case', () => {
    expect(findCaseCollisions(['a/foo.ts', 'a/foo.test.ts'])).toEqual([]);
    expect(findCaseCollisions(['a/Foo.tsx', 'a/Foo.ts'])).toEqual([]);
    expect(findCaseCollisions(['a/Foo.ts', 'a/foo.css'])).toEqual([]);
  });
});
