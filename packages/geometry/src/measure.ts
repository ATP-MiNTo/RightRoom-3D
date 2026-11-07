import type { Id, Vec2 } from '@rp/schema';
import { roundMm, type Mm } from '@rp/units';
import { innerRoom } from './innerPolygon';
import type { DetectedRoom } from './rooms';
import { dist, type GraphIn } from './types';

/** Length of a wall's room-side face as seen from this room; what the user types and reads. */
export function innerLength(g: GraphIn, room: Pick<DetectedRoom, 'edges'>, wallId: Id): Mm | null {
  const edge = innerRoom(g, room).edges.find((e) => e.wallId === wallId);
  return edge ? roundMm(dist(edge.from, edge.to)) : null;
}

export interface Measurement {
  dx: Mm;
  dy: Mm;
  distance: Mm;
}

export function measure(a: Vec2, b: Vec2): Measurement {
  return {
    dx: Math.abs(b.x - a.x),
    dy: Math.abs(b.y - a.y),
    distance: roundMm(dist(a, b)),
  };
}

/** Nearest inner-face corner within `radius`, or the input point when nothing is close. */
export function snapToCorners(p: Vec2, corners: readonly Vec2[], radius: Mm): Vec2 {
  let best = p;
  let bestD = radius;
  for (const c of corners) {
    const d = dist(p, c);
    if (d <= bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}
