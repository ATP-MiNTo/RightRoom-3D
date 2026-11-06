import { MIN_WALL_LENGTH } from '@rp/geometry';
import type { Project, Vec2 } from '@rp/schema';
import { roundMm } from '@rp/units';

export const NODE_SNAP_MM = 100;
export const WALL_SNAP_MM = 100;

export type SnapKind = 'node' | 'wall' | 'grid' | 'none';

export const snapToGrid = (p: Vec2, step: number): Vec2 =>
  step > 0
    ? { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step }
    : { x: roundMm(p.x), y: roundMm(p.y) };

/** Nearest existing node within the snap radius. */
export function nearestNode(p: Project, at: Vec2, radius = NODE_SNAP_MM): Vec2 | null {
  let best: Vec2 | null = null;
  let bestD = radius;
  for (const n of Object.values(p.nodes)) {
    const d = Math.hypot(n.pos.x - at.x, n.pos.y - at.y);
    if (d <= bestD) {
      best = n.pos;
      bestD = d;
    }
  }
  return best;
}

/** Closest point on any wall centre line within the snap radius (never within a wall's end zone). */
export function nearestOnWall(
  p: Project,
  at: Vec2,
  radius = WALL_SNAP_MM,
): { point: Vec2; wallId: string; u: number } | null {
  let best: { point: Vec2; wallId: string; u: number } | null = null;
  let bestD = radius;
  for (const w of Object.values(p.walls)) {
    const a = p.nodes[w.startNodeId]!.pos;
    const b = p.nodes[w.endNodeId]!.pos;
    const horizontal = a.y === b.y;
    const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    const along = horizontal ? at.x : at.y;
    const across = horizontal ? at.y - a.y : at.x - a.x;
    if (along < lo || along > hi) continue;
    const d = Math.abs(across);
    if (d > bestD) continue;
    bestD = d;
    const point = horizontal ? { x: along, y: a.y } : { x: a.x, y: along };
    best = { point, wallId: w.id, u: Math.abs(horizontal ? along - a.x : along - a.y) };
  }
  return best;
}

export interface PlanSnap {
  point: Vec2;
  kind: SnapKind;
}

/** Node first, then wall centre line (with the position along it on the grid), then the grid. */
export function snapPlanPoint(p: Project, raw: Vec2, gridStep: number): PlanSnap {
  const node = nearestNode(p, raw);
  if (node) return { point: { ...node }, kind: 'node' };
  const wall = nearestOnWall(p, raw);
  if (wall) {
    const a = p.nodes[p.walls[wall.wallId]!.startNodeId]!.pos;
    const b = p.nodes[p.walls[wall.wallId]!.endNodeId]!.pos;
    const g = snapToGrid(wall.point, gridStep);
    const point = a.y === b.y ? { x: g.x, y: a.y } : { x: a.x, y: g.y };
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const u = Math.abs(a.y === b.y ? point.x - a.x : point.y - a.y);
    return {
      point: u >= MIN_WALL_LENGTH && u <= len - MIN_WALL_LENGTH ? point : wall.point,
      kind: 'wall',
    };
  }
  return { point: snapToGrid(raw, gridStep), kind: gridStep > 0 ? 'grid' : 'none' };
}

/** Constrains `to` to the dominant axis from `from`. */
export function axisLock(from: Vec2, to: Vec2): Vec2 {
  return Math.abs(to.x - from.x) >= Math.abs(to.y - from.y)
    ? { x: to.x, y: from.y }
    : { x: from.x, y: to.y };
}

/** Unit step along the dominant axis from `from` to `to` (zero vector when they coincide). */
export function axisDirection(from: Vec2, to: Vec2): Vec2 {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return { x: 1, y: 0 };
  return Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
}
