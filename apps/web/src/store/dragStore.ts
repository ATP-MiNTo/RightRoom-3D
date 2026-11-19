import { create } from 'zustand';
import type { Guide } from '@rp/geometry';
import type { Id } from '@rp/schema';

/** Lamp fields a slider can preview. */
export type LightLive = { lumens?: number; kelvin?: number; beamAngle?: number; length?: number };

/** Transient drag preview. Nothing here is in history; the final value is committed on pointer up. */
export interface DragState {
  objectPositions: Record<Id, { x: number; y: number; z: number }>;
  guides: Guide[];
  flags: Record<Id, { collides: boolean; clearance: boolean }>;
  /** Preview poses of lamps being dragged. */
  lightPoses: Record<Id, { position: { x: number; y: number; z: number }; yaw?: number }>;
  /** Preview values of a lamp slider being dragged, before its single commit. */
  lightLive: Record<Id, LightLive>;
  /** Preview offsets of openings being dragged along their wall. */
  openingOffsets: Record<Id, number>;
  setObjects: (
    pos: DragState['objectPositions'],
    guides: Guide[],
    flags: DragState['flags'],
  ) => void;
  setLightPoses: (poses: DragState['lightPoses'], guides: Guide[]) => void;
  setLightLive: (id: Id, live: LightLive | null) => void;
  setOpeningOffset: (id: Id, offset: number) => void;
  clear: () => void;
}

export const useDragStore = create<DragState>()((set) => ({
  objectPositions: {},
  guides: [],
  flags: {},
  openingOffsets: {},
  lightPoses: {},
  lightLive: {},
  setObjects: (objectPositions, guides, flags) => set({ objectPositions, guides, flags }),
  setLightPoses: (lightPoses, guides) => set({ lightPoses, guides }),
  setLightLive: (id, live) =>
    set((s) => {
      const lightLive = { ...s.lightLive };
      if (live) lightLive[id] = live;
      else delete lightLive[id];
      return { lightLive };
    }),
  setOpeningOffset: (id, offset) =>
    set((s) => ({ openingOffsets: { ...s.openingOffsets, [id]: offset } })),
  clear: () =>
    set({ objectPositions: {}, guides: [], flags: {}, openingOffsets: {}, lightPoses: {} }),
}));
