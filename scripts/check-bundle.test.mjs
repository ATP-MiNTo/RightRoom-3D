import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TEST_HOOK_MARKER, findTestHooks } from './check-bundle.mjs';

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bundle-'));
  mkdirSync(join(dir, 'assets'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const put = (name, text) => writeFileSync(join(dir, 'assets', name), text);

describe('findTestHooks', () => {
  it('uses the marker the app installs', () => {
    expect(TEST_HOOK_MARKER).toBe('__RP_TEST__');
  });

  it('returns nothing for a clean production bundle', () => {
    put('index-abc.js', 'console.log("hello")');
    put('vendor-def.js', 'export default 1');
    expect(findTestHooks(join(dir, 'assets'))).toEqual([]);
  });

  it('names every js file that mentions the marker', () => {
    put('index-abc.js', 'window.__RP_TEST__ = {}');
    put('lazy-def.js', 'ok');
    put('other-ghi.js', 'x = "__RP_TEST__"');
    expect(findTestHooks(join(dir, 'assets'))).toEqual(['index-abc.js', 'other-ghi.js']);
  });

  it('ignores files that are not javascript', () => {
    put('index-abc.js', 'ok');
    put('notes.txt', '__RP_TEST__');
    put('index-abc.js.map', '__RP_TEST__');
    expect(findTestHooks(join(dir, 'assets'))).toEqual([]);
  });
});
