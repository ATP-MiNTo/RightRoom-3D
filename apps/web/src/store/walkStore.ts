import { create } from 'zustand';

/** Which way the on-screen walk buttons push: 1 forward, -1 back, 0 while neither is held. */
export type WalkHold = -1 | 0 | 1;

interface WalkState {
  hold: WalkHold;
  setHold: (hold: WalkHold) => void;
}

/**
 * The on-screen walk buttons. They sit outside the lazy 3D view, so they write here and the walk
 * camera reads it. UI only, never saved.
 */
export const useWalkStore = create<WalkState>()((set) => ({
  hold: 0,
  setHold: (hold) => set({ hold }),
}));
