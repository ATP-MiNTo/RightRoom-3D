import type { Id } from '@rp/schema';
import type { Aabb } from './aabbIndex';

/** Oriented rectangle in plan space. (ux, uy) and (vx, vy) are the unit axes of local x and z. */
export interface OBB2 {
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
}

export interface Clearance {
  front: number;
  back: number;
  left: number;
  right: number;
}

const OVERLAP_EPS = 0.5;

/**
 * Footprint of an object at plan position (x, z). The yaw follows three.js: a positive angle
 * about +y turns local +x towards -z. `grow` extends the box on each local side, which is how a
 * clearance zone is built (front = local +z).
 */
export function footprintOBB(
  pos: { x: number; z: number },
  size: { w: number; d: number },
  yawDeg: number,
  grow?: Clearance,
): OBB2 {
  const t = (yawDeg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const ux = c;
  const uy = -s;
  const vx = s;
  const vy = c;
  const g = grow ?? { front: 0, back: 0, left: 0, right: 0 };
  const dx = (g.right - g.left) / 2;
  const dz = (g.front - g.back) / 2;
  return {
    cx: pos.x + ux * dx + vx * dz,
    cy: pos.z + uy * dx + vy * dz,
    hx: size.w / 2 + (g.left + g.right) / 2,
    hy: size.d / 2 + (g.front + g.back) / 2,
    ux,
    uy,
    vx,
    vy,
  };
}

/** A rectangle given by plan axes, as used for door swings and wall footprints. */
export function aabbToOBB(b: Aabb): OBB2 {
  return {
    cx: (b.minX + b.maxX) / 2,
    cy: (b.minY + b.maxY) / 2,
    hx: (b.maxX - b.minX) / 2,
    hy: (b.maxY - b.minY) / 2,
    ux: 1,
    uy: 0,
    vx: 0,
    vy: 1,
  };
}

export function obbBounds(o: OBB2): Aabb {
  const ex = Math.abs(o.ux) * o.hx + Math.abs(o.vx) * o.hy;
  const ey = Math.abs(o.uy) * o.hx + Math.abs(o.vy) * o.hy;
  return { minX: o.cx - ex, maxX: o.cx + ex, minY: o.cy - ey, maxY: o.cy + ey };
}

/** Separating axis test; rectangles that only touch do not overlap. */
export function obbOverlap(a: OBB2, b: OBB2): boolean {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const axes: [number, number][] = [
    [a.ux, a.uy],
    [a.vx, a.vy],
    [b.ux, b.uy],
    [b.vx, b.vy],
  ];
  for (const [ax, ay] of axes) {
    const ra = a.hx * Math.abs(a.ux * ax + a.uy * ay) + a.hy * Math.abs(a.vx * ax + a.vy * ay);
    const rb = b.hx * Math.abs(b.ux * ax + b.uy * ay) + b.hy * Math.abs(b.vx * ax + b.vy * ay);
    if (Math.abs(dx * ax + dy * ay) >= ra + rb - OVERLAP_EPS) return false;
  }
  return true;
}

/**
 * Swing zone of a door or casement leaf: a square on one side of the wall. `a` is the wall
 * start, `d` its unit direction, `side` is +1 for the +n side. Without `leaf` the square's side
 * is the opening's width. With `leaf` it is that leaf's own width, sitting on the jamb the leaf is
 * hinged on ('start' is the wall start side), which is how each leaf of a double door is zoned.
 */
export function swingZone(
  a: { x: number; y: number },
  d: { x: number; y: number },
  offset: number,
  width: number,
  side: 1 | -1,
  leaf?: { width: number; hinge: 'start' | 'end' },
): OBB2 {
  const n = { x: -d.y * side, y: d.x * side };
  const size = leaf ? leaf.width : width;
  const from = leaf?.hinge === 'end' ? offset + width - size : offset;
  const along = from + size / 2;
  const out = size / 2;
  return {
    cx: a.x + d.x * along + n.x * out,
    cy: a.y + d.y * along + n.y * out,
    hx: size / 2,
    hy: size / 2,
    ux: d.x,
    uy: d.y,
    vx: n.x,
    vy: n.y,
  };
}

export interface PlacedItem {
  id: Id;
  obb: OBB2;
  /** Vertical extent in mm. */
  y0: number;
  y1: number;
  clearance?: OBB2;
  hidden?: boolean;
}

export interface CollisionFlags {
  collides: boolean;
  clearanceOverlap: boolean;
  hits: Id[];
}

const DOOR_HEIGHT = 2100;

/**
 * Checks one moving item against the neighbours the spatial index returned, plus wall and
 * door-swing rectangles. Hidden neighbours are ignored.
 */
export function collisionFlags(
  moving: PlacedItem,
  neighbours: readonly PlacedItem[],
  walls: readonly OBB2[],
  swings: readonly OBB2[],
): CollisionFlags {
  const hits: Id[] = [];
  let clearanceOverlap = false;
  for (const o of neighbours) {
    if (o.id === moving.id || o.hidden) continue;
    const yOverlap = Math.min(moving.y1, o.y1) - Math.max(moving.y0, o.y0) > OVERLAP_EPS;
    if (yOverlap && obbOverlap(moving.obb, o.obb)) hits.push(o.id);
    if (moving.clearance && obbOverlap(moving.clearance, o.obb)) clearanceOverlap = true;
    if (o.clearance && obbOverlap(o.clearance, moving.obb)) clearanceOverlap = true;
  }
  const hitWall = walls.some((w) => obbOverlap(moving.obb, w));
  const hitSwing = moving.y0 < DOOR_HEIGHT && swings.some((s) => obbOverlap(moving.obb, s));
  return { collides: hits.length > 0 || hitWall || hitSwing, clearanceOverlap, hits };
}
