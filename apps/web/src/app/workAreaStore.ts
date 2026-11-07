import { create } from 'zustand';
import type { Area } from './layout';

interface WorkAreaState {
  /** The measured size of the work area, or null before the first measurement. */
  area: Area | null;
  setArea: (area: Area) => void;
}

/**
 * The size of the work area as `PaneGrid` last measured it. Transient: never saved. Only the small
 * window reads it, to derive the corner it shows in.
 */
export const useWorkArea = create<WorkAreaState>()((set, get) => ({
  area: null,
  setArea: (area) => {
    const prev = get().area;
    if (!prev || prev.w !== area.w || prev.h !== area.h) set({ area });
  },
}));
