import { beforeEach, describe, expect, it } from 'vitest';
import type { LibraryItem } from '@rp/schema';
import { useLibrary } from './libraryStore';

const item = (id: string, name = id): LibraryItem => ({
  id,
  name,
  category: 'furniture',
  tags: [],
  createdAt: 'x',
  dims: { w: 1, d: 1, h: 1 },
  parts: [],
});

beforeEach(() => useLibrary.setState({ items: [] }));

describe('useLibrary', () => {
  it('sets, adds and replaces items in place', () => {
    useLibrary.getState().set([item('a'), item('b')]);
    useLibrary.getState().upsert(item('c'));
    useLibrary.getState().upsert(item('a', 'Renamed'));
    expect(useLibrary.getState().items.map((i) => [i.id, i.name])).toEqual([
      ['a', 'Renamed'],
      ['b', 'b'],
      ['c', 'c'],
    ]);
  });

  it('keeps the other items by identity on upsert, so their rows do not re-render', () => {
    const b = item('b');
    useLibrary.getState().set([item('a'), b]);
    useLibrary.getState().upsert(item('a', 'x'));
    expect(useLibrary.getState().items[1]).toBe(b);
  });

  it('removes an item, and leaves the list untouched for an unknown id', () => {
    useLibrary.getState().set([item('a'), item('b')]);
    useLibrary.getState().remove('a');
    expect(useLibrary.getState().items.map((i) => i.id)).toEqual(['b']);
    const before = useLibrary.getState().items;
    useLibrary.getState().remove('zzz');
    expect(useLibrary.getState().items).toBe(before);
  });
});
