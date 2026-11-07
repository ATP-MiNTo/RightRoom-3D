import { create } from 'zustand';
import {
  MAKER_MAX_SHAPES,
  newId,
  type Id,
  type MakerKind,
  type MakerShape,
  type Size,
} from '@rp/schema';
import { MAKER_COLORS, SUBTRACT_COLOR, newMakerShape } from '@rp/geometry';

/** Snapshots kept for undo; the oldest is dropped past this. */
export const MAKER_HISTORY_LIMIT = 200;
/** How far a duplicate sits from its original, in mm. */
const DUPLICATE_OFFSET = 100;

type Patch = Partial<Omit<MakerShape, 'id' | 'kind'>> & Record<string, unknown>;

/** What the preview last built: the result's size, or why it failed. Not part of the history. */
export interface MakerResult {
  dims: Size | null;
  error: string | null;
}

interface MakerState {
  shapes: MakerShape[];
  selectedId: Id | null;
  /** The library item being edited; null for a new one. */
  itemId: Id | null;
  itemName: string;
  /** JSON of the shapes as loaded or last saved, to tell whether there are unsaved changes. */
  baseline: string;
  past: MakerShape[][];
  future: MakerShape[][];
  /** Key of the last coalesced edit, so a run of colour-picker changes is one undo step. */
  lastKey: string | null;
  result: MakerResult;
  /** True once `load` has run for the open maker. */
  loaded: boolean;

  setResult: (r: MakerResult) => void;
  load: (shapes: MakerShape[], itemId: Id | null, name: string) => void;
  /** Clears everything when the maker closes, so the next open never shows stale shapes. */
  unload: () => void;
  markSaved: () => void;
  select: (id: Id | null) => void;
  addShape: (kind: MakerKind) => Id | null;
  updateShape: (id: Id, patch: Patch, coalesceKey?: string) => void;
  deleteShape: (id: Id) => void;
  duplicateShape: (id: Id) => Id | null;
  moveShape: (id: Id, by: -1 | 1) => void;
  undo: () => void;
  redo: () => void;
}

const snapshot = (shapes: MakerShape[]) => JSON.stringify(shapes);

export const useMaker = create<MakerState>()((set, get) => {
  /** Applies a change as one undo step, unless it coalesces with the previous edit. */
  const commit = (next: MakerShape[], selectedId: Id | null, key: string | null = null) => {
    const s = get();
    const merge = key !== null && key === s.lastKey;
    const past = merge ? s.past : [...s.past, s.shapes].slice(-MAKER_HISTORY_LIMIT);
    set({ shapes: next, selectedId, past, future: [], lastKey: key });
  };

  return {
    shapes: [],
    selectedId: null,
    itemId: null,
    itemName: '',
    baseline: snapshot([]),
    past: [],
    future: [],
    lastKey: null,
    result: { dims: null, error: null },
    loaded: false,

    setResult: (result) => set({ result }),
    load: (shapes, itemId, name) =>
      set({
        shapes,
        selectedId: null,
        itemId,
        itemName: name,
        baseline: snapshot(shapes),
        past: [],
        future: [],
        lastKey: null,
        result: { dims: null, error: null },
        loaded: true,
      }),
    unload: () =>
      set({
        shapes: [],
        selectedId: null,
        itemId: null,
        itemName: '',
        baseline: snapshot([]),
        past: [],
        future: [],
        lastKey: null,
        result: { dims: null, error: null },
        loaded: false,
      }),
    markSaved: () => set((s) => ({ baseline: snapshot(s.shapes) })),
    select: (id) => set({ selectedId: id, lastKey: null }),

    addShape: (kind) => {
      const s = get();
      if (s.shapes.length >= MAKER_MAX_SHAPES) return null;
      const shape = newMakerShape(
        kind,
        newId(),
        MAKER_COLORS[s.shapes.length % MAKER_COLORS.length],
      );
      commit([...s.shapes, shape], shape.id);
      return shape.id;
    },

    updateShape: (id, patch, coalesceKey) => {
      const s = get();
      const i = s.shapes.findIndex((x) => x.id === id);
      if (i < 0) return;
      const merged: MakerShape = { ...s.shapes[i]!, ...patch };
      // Switching to subtract recolours a shape still wearing a stock colour so it reads as a cut.
      if (
        patch.operation === 'subtract' &&
        !('color' in patch) &&
        MAKER_COLORS.includes(merged.color as never)
      )
        merged.color = SUBTRACT_COLOR;
      if (patch.operation === 'add' && !('color' in patch) && merged.color === SUBTRACT_COLOR)
        merged.color = MAKER_COLORS[0];
      if (JSON.stringify(merged) === JSON.stringify(s.shapes[i])) return;
      const next = s.shapes.slice();
      next[i] = merged;
      commit(next, s.selectedId, coalesceKey ? `${id}:${coalesceKey}` : null);
    },

    deleteShape: (id) => {
      const s = get();
      if (!s.shapes.some((x) => x.id === id)) return;
      commit(
        s.shapes.filter((x) => x.id !== id),
        s.selectedId === id ? null : s.selectedId,
      );
    },

    duplicateShape: (id) => {
      const s = get();
      const i = s.shapes.findIndex((x) => x.id === id);
      if (i < 0 || s.shapes.length >= MAKER_MAX_SHAPES) return null;
      const src = s.shapes[i]!;
      const copy = {
        ...structuredClone(src),
        id: newId(),
        position: { ...src.position, x: src.position.x + DUPLICATE_OFFSET },
      };
      const next = s.shapes.slice();
      next.splice(i + 1, 0, copy);
      commit(next, copy.id);
      return copy.id;
    },

    moveShape: (id, by) => {
      const s = get();
      const i = s.shapes.findIndex((x) => x.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= s.shapes.length) return;
      const next = s.shapes.slice();
      [next[i], next[j]] = [next[j]!, next[i]!];
      commit(next, s.selectedId);
    },

    undo: () => {
      const s = get();
      const prev = s.past[s.past.length - 1];
      if (!prev) return;
      set({
        shapes: prev,
        past: s.past.slice(0, -1),
        future: [...s.future, s.shapes],
        selectedId: prev.some((x) => x.id === s.selectedId) ? s.selectedId : null,
        lastKey: null,
      });
    },

    redo: () => {
      const s = get();
      const next = s.future[s.future.length - 1];
      if (!next) return;
      set({
        shapes: next,
        past: [...s.past, s.shapes],
        future: s.future.slice(0, -1),
        selectedId: next.some((x) => x.id === s.selectedId) ? s.selectedId : null,
        lastKey: null,
      });
    },
  };
});

export const makerDirty = (): boolean => {
  const s = useMaker.getState();
  return snapshot(s.shapes) !== s.baseline;
};
