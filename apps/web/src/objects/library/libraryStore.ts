import { create } from 'zustand';
import type { Id, LibraryItem } from '@rp/schema';

/**
 * The shared library in memory, as read when a project opens. Library edits write IndexedDB
 * first and then this store; they never go through the project's commit or history.
 */
export const useLibrary = create<{
  items: LibraryItem[];
  set: (items: LibraryItem[]) => void;
  /** Adds the item, or replaces the one with its id in place (a rename keeps its position). */
  upsert: (item: LibraryItem) => void;
  remove: (id: Id) => void;
}>()((set) => ({
  items: [],
  set: (items) => set({ items }),
  upsert: (item) =>
    set((s) => {
      const at = s.items.findIndex((i) => i.id === item.id);
      if (at < 0) return { items: [...s.items, item] };
      const items = [...s.items];
      items[at] = item;
      return { items };
    }),
  remove: (id) =>
    set((s) =>
      s.items.some((i) => i.id === id) ? { items: s.items.filter((i) => i.id !== id) } : s,
    ),
}));
