import { create } from 'zustand';
import type { Guide } from '@rp/geometry';
import type { Id } from '@rp/schema';

/** Transient drag preview. Nothing here is in history; the final value is committed on pointer up. */
export interface DragState {
  objectPositions: Record<Id, { x: number; y: number; z: number }>;
  guides: Guide[];
  flags: Record<Id, { collides: boolean; clearance: boolean }>;
  setObjects: (
    pos: DragState['objectPositions'],
    guides: Guide[],
    flags: DragState['flags'],
  ) => void;
  clear: () => void;
}

export const useDragStore = create<DragState>()((set) => ({
  objectPositions: {},
  guides: [],
  flags: {},
  setObjects: (objectPositions, guides, flags) => set({ objectPositions, guides, flags }),
  clear: () => set({ objectPositions: {}, guides: [], flags: {} }),
}));
