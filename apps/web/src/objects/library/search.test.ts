import { describe, expect, it } from 'vitest';
import type { LibraryItem } from '@rp/schema';
import { filterLibrary, formatTags, libraryCategories, MAX_TAGS, parseTags } from './search';

const item = (id: string, name: string, category: string, tags: string[] = []): LibraryItem => ({
  id,
  name,
  category,
  tags,
  createdAt: 'x',
  dims: { w: 1, d: 1, h: 1 },
  parts: [],
});

const items = [
  item('1', 'Shelf 10', 'Storage', ['oak']),
  item('2', 'Shelf 2', 'storage', ['Pine', 'tall']),
  item('3', 'Kitchen cabinet', 'Furniture', ['kitchen', 'white oak']),
  item('4', 'Stool', 'Seating'),
];
const names = (list: LibraryItem[]) => list.map((i) => i.name);

describe('parseTags', () => {
  it('splits on commas, trims, drops empties and case duplicates', () => {
    expect(parseTags(' oak,  Kitchen ,,oak , KITCHEN, white   oak ')).toEqual([
      'oak',
      'Kitchen',
      'white oak',
    ]);
    expect(parseTags('')).toEqual([]);
    expect(formatTags(['a', 'b c'])).toBe('a, b c');
  });

  it('caps the number and length of tags', () => {
    const many = Array.from({ length: 30 }, (_, i) => `t${i}`).join(',');
    expect(parseTags(many)).toHaveLength(MAX_TAGS);
    expect(parseTags('x'.repeat(100))[0]).toHaveLength(40);
  });
});

describe('filterLibrary', () => {
  it('sorts by name with natural number order when nothing is typed', () => {
    expect(names(filterLibrary(items, '', ''))).toEqual([
      'Kitchen cabinet',
      'Shelf 2',
      'Shelf 10',
      'Stool',
    ]);
  });

  it('matches name, category and tags ignoring case', () => {
    expect(names(filterLibrary(items, 'SHELF', ''))).toEqual(['Shelf 2', 'Shelf 10']);
    expect(names(filterLibrary(items, 'seat', ''))).toEqual(['Stool']);
    expect(names(filterLibrary(items, 'oak', ''))).toEqual(['Kitchen cabinet', 'Shelf 10']);
    expect(names(filterLibrary(items, 'pine', ''))).toEqual(['Shelf 2']);
  });

  it('needs every word to match somewhere', () => {
    expect(names(filterLibrary(items, 'shelf tall', ''))).toEqual(['Shelf 2']);
    expect(names(filterLibrary(items, 'shelf kitchen', ''))).toEqual([]);
  });

  it('filters by category ignoring case', () => {
    expect(names(filterLibrary(items, '', 'STORAGE'))).toEqual(['Shelf 2', 'Shelf 10']);
    expect(names(filterLibrary(items, 'oak', 'storage'))).toEqual(['Shelf 10']);
  });

  it('lists each category once', () => {
    expect(libraryCategories(items)).toEqual(['Furniture', 'Seating', 'Storage']);
  });
});
