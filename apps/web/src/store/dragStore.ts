import { create } from 'zustand';
import type { Guide } from '@rp/geometry';
import type { Id } from '@rp/schema';

/** Transient drag preview. Nothing here is in history; the final value is committed on pointer up. */
export interface DragState {
  objectPositions: Record<Id, { x: number; y: number; z: number }>;
  guides: Guide[];
  flags: Record<Id, { collides: boolean; clearance: boolean }>;
  /** Preview offsets of openings being dragged along their wall. */
  openingOffsets: Record<Id, number>;
  setObjects: (
    pos: DragState['objectPositions'],
    guides: Guide[],
    flags: DragState['flags'],
  ) => void;
  setOpeningOffset: (id: Id, offset: number) => void;
  clear: () => void;
}

export const useDragStore = create<DragState>()((set) => ({
  objectPositions: {},
  guides: [],
  flags: {},
  openingOffsets: {},
  setObjects: (objectPositions, guides, flags) => set({ objectPositions, guides, flags }),
  setOpeningOffset: (id, offset) =>
    set((s) => ({ openingOffsets: { ...s.openingOffsets, [id]: offset } })),
  clear: () => set({ objectPositions: {}, guides: [], flags: {}, openingOffsets: {} }),
}));
