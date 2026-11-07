import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { TEST_HOOK_MARKER, findTestHooks, startupChunks, startupSize } from './check-bundle.mjs';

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

describe('startupChunks', () => {
  const html = `<!doctype html><html><head>
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
    <link rel="modulepreload" crossorigin href="/assets/three.core-def.js">
    <link rel="modulepreload" href="/assets/events-ghi.js">
    <link rel="stylesheet" crossorigin href="/assets/index-xyz.css">
    <link rel="icon" href="/favicon.svg">
  </head><body></body></html>`;

  it('lists the entry script and the preloaded js chunks, not css or lazy chunks', () => {
    writeFileSync(join(dir, 'index.html'), html);
    put('MakerView-lazy.js', 'x');
    expect(startupChunks(dir)).toEqual(['index-abc.js', 'three.core-def.js', 'events-ghi.js']);
  });

  it('sums the gzipped size of every start-up chunk and ignores lazy ones', () => {
    writeFileSync(join(dir, 'index.html'), html);
    const a = 'a'.repeat(5000) + 'one';
    const b = 'b'.repeat(7000) + 'two';
    put('index-abc.js', a);
    put('three.core-def.js', b);
    put('events-ghi.js', 'c');
    put('MakerView-lazy.js', 'z'.repeat(100000));
    const gz = (t) => gzipSync(Buffer.from(t)).length;
    expect(startupSize(dir)).toEqual({
      files: ['index-abc.js', 'three.core-def.js', 'events-ghi.js'],
      sizes: [gz(a), gz(b), gz('c')],
      total: gz(a) + gz(b) + gz('c'),
    });
  });

  it('fails when index.html names no entry script', () => {
    writeFileSync(join(dir, 'index.html'), '<html></html>');
    expect(() => startupChunks(dir)).toThrow(/entry/);
  });
});
