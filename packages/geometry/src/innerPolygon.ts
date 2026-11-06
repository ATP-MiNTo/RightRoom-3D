import type { Id, Vec2 } from '@rp/schema';
import { roundMm } from '@rp/units';
import { wallAxis } from './graph';
import type { DetectedRoom } from './rooms';
import { dist, type GraphIn } from './types';

export interface InnerEdge {
  wallId: Id;
  from: Vec2;
  to: Vec2;
}

export interface InnerRoom {
  /** Room-side polygon, same winding as the centre-line face. */
  polygon: Vec2[];
  /** One entry per boundary wall; `from`/`to` lie on the wall's room-side face. */
  edges: InnerEdge[];
}

interface Line {
  p: Vec2;
  d: Vec2;
}

function intersect(l1: Line, l2: Line): Vec2 {
  // Axis-aligned perpendicular lines: pick the fixed coordinate of each.
  const x = l1.d.x === 0 ? l1.p.x : l2.p.x;
  const y = l1.d.y === 0 ? l1.p.y : l2.p.y;
  return { x, y };
}

/**
 * Offsets every boundary wall by half its thickness towards the room and joins neighbours at
 * their corner. Collinear neighbours (a wall split at a T node) produce a step when their
 * thicknesses differ.
 */
export function innerRoom(g: GraphIn, room: Pick<DetectedRoom, 'edges'>): InnerRoom {
  const n = room.edges.length;
  const lines: Line[] = room.edges.map((e) => {
    const w = g.walls[e.wallId]!;
    const a = g.nodes[e.from]!;
    const { d } = wallAxis(g, { ...w, a: e.from, b: e.to });
    // Faces are traced with the interior on the (-dy, dx) side.
    const inward = { x: -d.y, y: d.x };
    const half = w.thickness / 2;
    return { p: { x: a.x + inward.x * half, y: a.y + inward.y * half }, d };
  });

  const polygon: Vec2[] = [];
  const edges: InnerEdge[] = [];
  const starts: Vec2[] = new Array<Vec2>(n);
  const ends: Vec2[] = new Array<Vec2>(n);
  for (let i = 0; i < n; i++) {
    const prev = lines[(i + n - 1) % n]!;
    const cur = lines[i]!;
    const node = g.nodes[room.edges[i]!.from]!;
    const collinear = prev.d.x * cur.d.x + prev.d.y * cur.d.y !== 0;
    if (collinear) {
      const w0 = g.walls[room.edges[(i + n - 1) % n]!.wallId]!;
      const w1 = g.walls[room.edges[i]!.wallId]!;
      const o0 = { x: -prev.d.y * (w0.thickness / 2), y: prev.d.x * (w0.thickness / 2) };
      const o1 = { x: -cur.d.y * (w1.thickness / 2), y: cur.d.x * (w1.thickness / 2) };
      ends[(i + n - 1) % n] = { x: node.x + o0.x, y: node.y + o0.y };
      starts[i] = { x: node.x + o1.x, y: node.y + o1.y };
    } else {
      const c = intersect(prev, cur);
      ends[(i + n - 1) % n] = c;
      starts[i] = c;
    }
  }
  for (let i = 0; i < n; i++) {
    const s = starts[i]!;
    const e = ends[i]!;
    edges.push({ wallId: room.edges[i]!.wallId, from: s, to: e });
    if (polygon.length === 0 || dist(polygon[polygon.length - 1]!, s) > 0) polygon.push(s);
    if (dist(s, e) > 0) polygon.push(e);
  }
  if (polygon.length > 1 && dist(polygon[0]!, polygon[polygon.length - 1]!) === 0) polygon.pop();
  return { polygon: polygon.map(roundPoint), edges };
}

const roundPoint = (p: Vec2): Vec2 => ({ x: roundMm(p.x), y: roundMm(p.y) });
