import { describe, expect, it } from 'vitest';
import { highlightOf } from './highlight';

const sel = (ids: string[], kind: 'object' | 'wall' = 'object') => ({
  selection: { kind: ids.length ? kind : ('none' as const), ids, partId: null },
});

describe('highlightOf', () => {
  it('is plain when nothing is selected', () => {
    expect(highlightOf({ ...sel([]), armedObject: null }, 'a', undefined)).toBe(0);
  });

  it('marks a selected object, and a member of a selected group', () => {
    expect(highlightOf({ ...sel(['a']), armedObject: null }, 'a', undefined)).toBe(1);
    expect(highlightOf({ ...sel(['g']), armedObject: null }, 'a', 'g')).toBe(1);
    expect(highlightOf({ ...sel(['b']), armedObject: null }, 'a', 'g')).toBe(0);
  });

  it('does not mark an object when something else is selected', () => {
    expect(highlightOf({ ...sel(['a'], 'wall'), armedObject: null }, 'a', undefined)).toBe(0);
  });

  it('marks the armed object, and the members of an armed group, more strongly', () => {
    expect(highlightOf({ ...sel(['a']), armedObject: 'a' }, 'a', undefined)).toBe(2);
    expect(highlightOf({ ...sel(['g']), armedObject: 'g' }, 'a', 'g')).toBe(2);
    expect(highlightOf({ ...sel(['g']), armedObject: 'g' }, 'z', undefined)).toBe(0);
  });
});
