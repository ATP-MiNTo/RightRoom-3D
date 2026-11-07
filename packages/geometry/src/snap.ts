import type { Aabb } from './aabbIndex';
import { roundMm } from '@rp/units';

export interface HelperSettings {
  surfaceSnap: boolean;
  edgeSnap: boolean;
  alignGuides: boolean;
  gridSnap: boolean;
  /** mm: 10, 50 or 100 (1, 5, 10 cm). */
  gridStep: 10 | 50 | 100;
  clearance: boolean;
  collision: boolean;
}

export const DEFAULT_HELPERS: HelperSettings = {
  surfaceSnap: true,
  edgeSnap: true,
  alignGuides: true,
  gridSnap: true,
  gridStep: 10,
  clearance: true,
  collision: true,
};

export const ALL_HELPERS_OFF: HelperSettings = {
  ...DEFAULT_HELPERS,
  surfaceSnap: false,
  edgeSnap: false,
  alignGuides: false,
  gridSnap: false,
  clearance: false,
  collision: false,
};

export const EDGE_SNAP_MM = 20;
export const GUIDE_SNAP_MM = 5;

export interface SnapSubject {
  /** Footprint centre in plan space plus the base height. */
  x: number;
  z: number;
  y: number;
  /** Half extents of the footprint's bounding box (already rotated). */
  halfX: number;
  halfZ: number;
}

export interface SnapNeighbour {
  box: Aabb;
  top: number;
}

/** An inner wall face: a line at `at` along one axis, spanning [lo, hi] on the other. */
export interface WallFaceLine {
  axis: 'x' | 'z';
  at: number;
  lo: number;
  hi: number;
}

export interface Guide {
  axis: 'x' | 'z';
  value: number;
  from: number;
  to: number;
}

export interface SnapResult {
  position: { x: number; y: number; z: number };
  guides: Guide[];
}

function nearest(values: readonly number[], mine: readonly number[], limit: number): number | null {
  let best: number | null = null;
  let bestAbs = limit + 1;
  for (const v of values) {
    for (const m of mine) {
      const d = v - m;
      if (Math.abs(d) < bestAbs) {
        best = d;
        bestAbs = Math.abs(d);
      }
    }
  }
  return best !== null && bestAbs <= limit ? best : null;
}

/**
 * Snaps a dragged footprint. Per axis the first helper that applies wins, in the order edge
 * snap (wall faces and neighbour edges), alignment guides, grid. Holding Alt skips everything.
 */
export function snapPosition(
  subject: SnapSubject,
  settings: HelperSettings,
  neighbours: readonly SnapNeighbour[],
  faces: readonly WallFaceLine[],
  altHeld: boolean,
): SnapResult {
  const rounded = { x: roundMm(subject.x), y: roundMm(subject.y), z: roundMm(subject.z) };
  if (altHeld) return { position: rounded, guides: [] };

  const pos = { x: subject.x, z: subject.z };
  const half = { x: subject.halfX, z: subject.halfZ };
  const guides: Guide[] = [];

  for (const axis of ['x', 'z'] as const) {
    const other = axis === 'x' ? 'z' : 'x';
    const lo = pos[axis] - half[axis];
    const hi = pos[axis] + half[axis];
    const mineEdges = [lo, hi];
    const crossLo = pos[other] - half[other];
    const crossHi = pos[other] + half[other];
    const boxMin = (b: Aabb) => (axis === 'x' ? b.minX : b.minY);
    const boxMax = (b: Aabb) => (axis === 'x' ? b.maxX : b.maxY);
    const crossMin = (b: Aabb) => (other === 'x' ? b.minX : b.minY);
    const crossMax = (b: Aabb) => (other === 'x' ? b.maxX : b.maxY);

    let moved = false;
    const edgeTargets: number[] = [];
    if (settings.surfaceSnap) {
      for (const f of faces) {
        if (f.axis === axis && f.lo < crossHi && crossLo < f.hi) edgeTargets.push(f.at);
      }
    }
    if (settings.edgeSnap) {
      for (const n of neighbours) {
        if (crossMin(n.box) < crossHi && crossLo < crossMax(n.box))
          edgeTargets.push(boxMin(n.box), boxMax(n.box));
      }
    }
    const edgeDelta = nearest(edgeTargets, mineEdges, EDGE_SNAP_MM);
    if (edgeDelta !== null) {
      pos[axis] += edgeDelta;
      moved = true;
    }

    if (!moved && settings.alignGuides) {
      const targets = neighbours.flatMap((n) => [
        boxMin(n.box),
        (boxMin(n.box) + boxMax(n.box)) / 2,
        boxMax(n.box),
      ]);
      const delta = nearest(targets, [lo, pos[axis], hi], GUIDE_SNAP_MM);
      if (delta !== null) {
        pos[axis] += delta;
        moved = true;
      }
    }

    if (!moved && settings.gridSnap) {
      pos[axis] = Math.round(pos[axis] / settings.gridStep) * settings.gridStep;
    }
  }

  if (settings.alignGuides) {
    for (const axis of ['x', 'z'] as const) {
      const mine = [pos[axis] - half[axis], pos[axis], pos[axis] + half[axis]];
      for (const n of neighbours) {
        const bmin = axis === 'x' ? n.box.minX : n.box.minY;
        const bmax = axis === 'x' ? n.box.maxX : n.box.maxY;
        const hit = [bmin, (bmin + bmax) / 2, bmax].find((v) =>
          mine.some((m) => Math.abs(m - v) < 0.5),
        );
        if (hit === undefined) continue;
        const cmin = axis === 'x' ? n.box.minY : n.box.minX;
        const cmax = axis === 'x' ? n.box.maxY : n.box.maxX;
        const other = axis === 'x' ? 'z' : 'x';
        guides.push({
          axis,
          value: hit,
          from: Math.min(cmin, pos[other] - half[other]),
          to: Math.max(cmax, pos[other] + half[other]),
        });
      }
    }
  }

  let y = subject.y;
  if (settings.surfaceSnap) {
    const stacks = neighbours
      .filter(
        (n) =>
          n.box.minX < pos.x + half.x &&
          pos.x - half.x < n.box.maxX &&
          n.box.minY < pos.z + half.z &&
          pos.z - half.z < n.box.maxY &&
          Math.abs(subject.y - n.top) <= EDGE_SNAP_MM,
      )
      .map((n) => n.top);
    if (stacks.length > 0) y = Math.max(...stacks);
    else if (Math.abs(subject.y) <= EDGE_SNAP_MM) y = 0;
  }

  return { position: { x: roundMm(pos.x), y: roundMm(y), z: roundMm(pos.z) }, guides };
}
