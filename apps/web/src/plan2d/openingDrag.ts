import { dragOpeningOffset, wallAxisU } from '@rp/geometry';
import type { Id, Vec2 } from '@rp/schema';
import { updateOpening } from '../store/actions';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

export interface OpeningDrag {
  move: (mm: Vec2) => void;
  /** Commits once, and only when the offset changed. */
  end: () => void;
  /** Drops the preview without a commit. */
  cancel: () => void;
}

/** Starts dragging an opening along its wall. Null when the opening or its wall is gone. */
export function beginOpeningDrag(id: Id, startMm: Vec2): OpeningDrag | null {
  const p = useProjectStore.getState().project;
  const o = p.openings[id];
  const wall = o && p.walls[o.wallId];
  if (!o || !wall) return null;
  const a = p.nodes[wall.startNodeId]!.pos;
  const b = p.nodes[wall.endNodeId]!.pos;
  // the same length updateOpening validates against
  const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const startU = wallAxisU(a, b, startMm);
  const startOffset = o.offset;
  let current = startOffset;
  return {
    move: (mm) => {
      const next = dragOpeningOffset(
        startOffset,
        wallAxisU(a, b, mm) - startU,
        o.width,
        length,
        useUiStore.getState().planGrid,
      );
      current = next;
      useDragStore.getState().setOpeningOffset(id, next);
    },
    end: () => {
      useDragStore.getState().clear();
      if (current !== startOffset) updateOpening(id, { offset: current });
    },
    cancel: () => useDragStore.getState().clear(),
  };
}
