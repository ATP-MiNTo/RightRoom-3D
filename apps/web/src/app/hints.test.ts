import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HINTS } from './hints';

const root = join(import.meta.dirname, '..');

const sources = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
  .map((f) => readFileSync(join(root, f), 'utf8'));

const USED = /\bhint(?:=\{?|:\s*)['"]([^'"]+)['"]/g;
const referenced = new Set(sources.flatMap((src) => [...src.matchAll(USED)].map((m) => m[1]!)));

describe('HINTS', () => {
  it('has an entry for every hint the screens refer to', () => {
    expect(referenced.size).toBeGreaterThan(0);
    for (const key of referenced) expect(Object.keys(HINTS), key).toContain(key);
  });

  it('has no entry that no screen uses', () => {
    const text = sources.join('\n');
    for (const key of Object.keys(HINTS)) {
      expect(text.includes(`'${key}'`) || text.includes(`"${key}"`), key).toBe(true);
    }
  });

  it('is one short sentence per hint', () => {
    for (const [key, text] of Object.entries(HINTS)) {
      expect(text.length, key).toBeLessThan(180);
      expect(text, key).toMatch(/[.)]$/);
      expect(text.slice(0, -1), key).not.toMatch(/[.!?]\s/);
    }
  });
});
