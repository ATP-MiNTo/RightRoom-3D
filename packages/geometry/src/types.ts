import type { Id, Vec2 } from '@rp/schema';
import type { Mm } from '@rp/units';

export interface GraphWall {
  id: Id;
  a: Id;
  b: Id;
  thickness: Mm;
}

/** Wall graph as the geometry package sees it: no levels, no faces, no materials. */
export interface GraphIn {
  nodes: Record<Id, Vec2>;
  walls: Record<Id, GraphWall>;
}

export interface Rect {
  u0: number;
  u1: number;
  h0: number;
  h1: number;
}

export type Poly = Vec2[];

export const polyArea = (p: readonly Vec2[]): number => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
};

export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
