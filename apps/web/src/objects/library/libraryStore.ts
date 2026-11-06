import { create } from 'zustand';
import type { LibraryItem } from '@rp/schema';

export const useLibrary = create<{
  items: LibraryItem[];
  set: (items: LibraryItem[]) => void;
  upsert: (item: LibraryItem) => void;
}>()((set) => ({
  items: [],
  set: (items) => set({ items }),
  upsert: (item) => set((s) => ({ items: [...s.items.filter((i) => i.id !== item.id), item] })),
}));
