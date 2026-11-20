import { isDoorKind, type Id, type Project, type Vec2 } from '@rp/schema';
import { interiorPoint } from './interiorPoint';

/** Eye height of the walk camera above the level floor, mm. */
export const WALK_EYE_HEIGHT = 1600;
/** How close the walk camera's eye may come to a wall body, mm. */
export const WALK_CLEARANCE = 250;

/** An axis-aligned plan box in mm. */
export interface WalkBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A mutable plan point, so the walker can write its next position without allocating. */
export interface MutableVec2 {
  x: number;
  y: number;
}

/**
 * The solid parts of every wall as plan boxes: each wall is a rectangle around its centre line,
 * `thickness` wide and reaching half the thickness past each end so corners are closed, with a
 * gap wherever a door opening is. Windows do not open a gap. Walls are orthogonal, so each piece
 * is its own bounding box; a slanted wall would get a larger, conservative box.
 */
export function walkBlockers(p: Pick<Project, 'nodes' | 'walls' | 'openings'>): WalkBox[] {
  const doors = new Map<Id, [number, number][]>();
  for (const o of Object.values(p.openings)) {
    if (!isDoorKind(o.kind)) continue;
    const list = doors.get(o.wallId);
    const span: [number, number] = [o.offset, o.offset + o.width];
    if (list) list.push(span);
    else doors.set(o.wallId, [span]);
  }
  const boxes: WalkBox[] = [];
  for (const w of Object.values(p.walls)) {
    const a = p.nodes[w.startNodeId]?.pos;
    const b = p.nodes[w.endNodeId]?.pos;
    if (!a || !b) continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length === 0) continue;
    const dx = (b.x - a.x) / length;
    const dy = (b.y - a.y) / length;
    const half = w.thickness / 2;
    const gaps = (doors.get(w.id) ?? []).slice().sort((s, t) => s[0] - t[0]);
    let u = 0;
    const solid = (u0: number, u1: number) => {
      if (u1 <= u0) return;
      const s0 = u0 === 0 ? -half : u0;
      const s1 = u1 === length ? length + half : u1;
      const xs = [a.x + dx * s0 - dy * half, a.x + dx * s0 + dy * half];
      const ys = [a.y + dy * s0 + dx * half, a.y + dy * s0 - dx * half];
      xs.push(a.x + dx * s1 - dy * half, a.x + dx * s1 + dy * half);
      ys.push(a.y + dy * s1 + dx * half, a.y + dy * s1 - dx * half);
      boxes.push({
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
      });
    };
    for (const [g0, g1] of gaps) {
      const lo = Math.max(0, g0);
      const hi = Math.min(length, g1);
      if (hi <= lo) continue;
      solid(u, lo);
      u = Math.max(u, hi);
    }
    solid(u, length);
  }
  return boxes;
}

const CELL = 1000;
const cellKey = (cx: number, cy: number): number => (cx + 0x8000) * 0x10000 + (cy + 0x8000);
const NONE: readonly number[] = [];

/**
 * The walls the walker can bump into, built once per change of the walls. Each box is entered,
 * grown by the clearance, into every 1 m grid cell it overlaps, so the boxes near a point are
 * the ones listed in that point's own cell and a step reads one cell without allocating.
 */
export class WalkWorld {
  readonly boxes: readonly WalkBox[];
  readonly clearance: number;
  private readonly cells = new Map<number, number[]>();

  constructor(boxes: readonly WalkBox[], clearance = WALK_CLEARANCE) {
    this.boxes = boxes;
    this.clearance = clearance;
    boxes.forEach((b, i) => {
      const x0 = Math.floor((b.minX - clearance) / CELL);
      const x1 = Math.floor((b.maxX + clearance) / CELL);
      const y0 = Math.floor((b.minY - clearance) / CELL);
      const y1 = Math.floor((b.maxY + clearance) / CELL);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const key = cellKey(x, y);
          const cell = this.cells.get(key);
          if (cell) cell.push(i);
          else this.cells.set(key, [i]);
        }
    });
  }

  /** Indexes into `boxes` of the boxes that may be within the clearance of the point. */
  near(x: number, y: number): readonly number[] {
    return this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(y / CELL))) ?? NONE;
  }
}

/** Pushes the point out of every box it is closer to than the clearance. Writes into `out`. */
function pushOut(world: WalkWorld, x: number, y: number, out: MutableVec2): void {
  const r = world.clearance;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    const ids = world.near(x, y);
    for (let i = 0; i < ids.length; i++) {
      const b = world.boxes[ids[i]!]!;
      const cx = x < b.minX ? b.minX : x > b.maxX ? b.maxX : x;
      const cy = y < b.minY ? b.minY : y > b.maxY ? b.maxY : y;
      const ox = x - cx;
      const oy = y - cy;
      const d2 = ox * ox + oy * oy;
      if (d2 >= r * r - 1e-6) continue;
      moved = true;
      if (d2 > 0) {
        const d = Math.sqrt(d2);
        x = cx + (ox / d) * r;
        y = cy + (oy / d) * r;
        continue;
      }
      // inside the box: leave by the nearest side
      const left = x - b.minX;
      const right = b.maxX - x;
      const top = y - b.minY;
      const bottom = b.maxY - y;
      const m = Math.min(left, right, top, bottom);
      if (m === left) x = b.minX - r;
      else if (m === right) x = b.maxX + r;
      else if (m === top) y = b.minY - r;
      else y = b.maxY + r;
    }
    if (!moved) break;
  }
  out.x = x;
  out.y = y;
}

/**
 * Moves the walker from `from` by (dx, dy) mm, sliding along walls and never coming closer to a
 * wall body than the clearance. The move is split into steps of at most half the clearance so a
 * fast step cannot pass through a wall. Writes the result into `out`, which may be `from`.
 */
export function walkMove(
  world: WalkWorld,
  from: Readonly<MutableVec2>,
  dx: number,
  dy: number,
  out: MutableVec2,
): MutableVec2 {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (world.clearance / 2)));
  const sx = dx / steps;
  const sy = dy / steps;
  out.x = from.x;
  out.y = from.y;
  for (let i = 0; i < steps; i++) pushOut(world, out.x + sx, out.y + sy, out);
  return out;
}

/** Where the walk camera starts: a plan point in mm and the unit plan direction it looks along. */
export interface WalkStart {
  pos: Vec2;
  dir: Vec2;
}

/**
 * The walk start: inside the largest room (its centre, or a point inside it when the centre is
 * not), looking along the room's longer side. With no room, the fallback point looking along +x.
 */
export function walkStart(
  rooms: readonly { inner: readonly Vec2[]; area: number }[],
  fallback: Vec2,
): WalkStart {
  let best: { inner: readonly Vec2[]; area: number } | null = null;
  for (const r of rooms)
    if (r.inner.length >= 3 && (!best || Math.abs(r.area) > Math.abs(best.area))) best = r;
  if (!best) return { pos: { x: fallback.x, y: fallback.y }, dir: { x: 1, y: 0 } };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const q of best.inner) {
    minX = Math.min(minX, q.x);
    maxX = Math.max(maxX, q.x);
    minY = Math.min(minY, q.y);
    maxY = Math.max(maxY, q.y);
  }
  return {
    pos: interiorPoint(best.inner),
    dir: maxX - minX >= maxY - minY ? { x: 1, y: 0 } : { x: 0, y: 1 },
  };
}
