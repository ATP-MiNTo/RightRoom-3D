import type { LibraryItem } from '@rp/schema';

/** Longest tag kept, in characters, and the most tags on one item. */
export const MAX_TAG_LENGTH = 40;
export const MAX_TAGS = 20;

/**
 * Tags from comma-separated text: trimmed, inner runs of spaces collapsed, empty ones dropped,
 * duplicates (ignoring case) dropped with the first spelling kept, at most `MAX_TAGS`.
 */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(',')) {
    const tag = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length === MAX_TAGS) break;
  }
  return out;
}

export const formatTags = (tags: readonly string[]): string => tags.join(', ');

/** The distinct categories, ignoring case (first spelling kept), sorted by name. */
export function libraryCategories(items: readonly LibraryItem[]): string[] {
  const byKey = new Map<string, string>();
  for (const i of items) {
    const key = i.category.trim().toLowerCase();
    if (key && !byKey.has(key)) byKey.set(key, i.category.trim());
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * Items matching the search text and category, sorted by name (natural number order), then id.
 * Every word of `query` must appear, ignoring case, in the name, the category or one of the tags.
 * An empty `category` matches every category; otherwise it is compared ignoring case.
 */
export function filterLibrary(
  items: readonly LibraryItem[],
  query: string,
  category: string,
): LibraryItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const cat = category.trim().toLowerCase();
  return items
    .filter((i) => {
      if (cat && i.category.trim().toLowerCase() !== cat) return false;
      if (words.length === 0) return true;
      const hay = [i.name, i.category, ...i.tags].map((s) => s.toLowerCase());
      return words.every((w) => hay.some((h) => h.includes(w)));
    })
    .sort((a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id));
}
