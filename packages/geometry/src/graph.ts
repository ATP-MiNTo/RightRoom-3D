import type { Id, Vec2 } from '@rp/schema';
import type { GraphIn, GraphWall } from './types';

export interface WallAxis {
  /** Unit direction a -> b; components are -1, 0 or 1. */
  d: Vec2;
  length: number;
  horizontal: boolean;
}

/** Direction of a wall. Walls are axis-aligned; anything else is rejected. */
export function wallAxis(g: GraphIn, w: GraphWall): WallAxis {
  const a = g.nodes[w.a];
  const b = g.nodes[w.b];
  if (!a || !b) throw new Error(`wall ${w.id} references a missing node`);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if ((dx !== 0 && dy !== 0) || (dx === 0 && dy === 0)) {
    throw new Error(`wall ${w.id} is not axis-aligned or has zero length`);
  }
  return {
    d: { x: Math.sign(dx), y: Math.sign(dy) },
    length: Math.abs(dx) + Math.abs(dy),
    horizontal: dy === 0,
  };
}

/** Node -> incident wall ids. Build once per graph and share between queries. */
export function incidentWalls(g: GraphIn): Map<Id, Id[]> {
  const m = new Map<Id, Id[]>();
  for (const w of Object.values(g.walls)) {
    for (const n of [w.a, w.b]) {
      const list = m.get(n);
      if (list) list.push(w.id);
      else m.set(n, [w.id]);
    }
  }
  return m;
}

export const otherEnd = (w: GraphWall, nodeId: Id): Id => (w.a === nodeId ? w.b : w.a);
