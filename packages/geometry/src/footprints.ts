import type { Id, Vec2 } from '@rp/schema';
import { incidentWalls, wallAxis } from './graph';
import type { GraphIn, GraphWall } from './types';

export interface WallShape {
  wallId: Id;
  /** Centre-line start and direction. */
  origin: Vec2;
  d: Vec2;
  /** Unit normal, (-d.y, d.x). */
  n: Vec2;
  length: number;
  thickness: number;
  /** How far the footprint reaches past the start/end node along the centre line (may be negative). */
  extStart: number;
  extEnd: number;
  /** Corner order: start-left, end-left, end-right, start-right with "left" = +n. */
  corners: [Vec2, Vec2, Vec2, Vec2];
}

export type Topology = Map<Id, Id[]>;
export const topologyOf = (g: GraphIn): Topology => incidentWalls(g);

/**
 * Joint rules, chosen so footprints tile without overlap:
 * - free end: square.
 * - corner of two perpendicular walls: the horizontal wall grows by half the other's thickness, the
 *   vertical one shrinks by half of the horizontal wall's.
 * - collinear pair: both stop at the node.
 * - T or X: stems stop at the face of the through run; the run itself stops at the node.
 */
function endExtension(g: GraphIn, topo: Topology, w: GraphWall, nodeId: Id, dOut: Vec2): number {
  const ids = topo.get(nodeId) ?? [];
  if (ids.length <= 1) return 0;
  const others = ids.filter((id) => id !== w.id).map((id) => g.walls[id]!);
  const parallel = (o: GraphWall) => {
    const od = wallAxis(g, o).d;
    return od.x * dOut.x + od.y * dOut.y !== 0;
  };
  if (ids.length === 2) {
    const o = others[0]!;
    if (parallel(o)) return 0;
    return wallAxis(g, w).horizontal ? o.thickness / 2 : -o.thickness / 2;
  }
  // Three or more walls: this wall is a stem if nothing collinear continues through the node.
  const collinearPartner = others.some(parallel);
  if (collinearPartner) return 0;
  return -Math.max(0, ...others.map((o) => o.thickness / 2));
}

export function wallShape(g: GraphIn, topo: Topology, wallId: Id): WallShape {
  const w = g.walls[wallId]!;
  const { d, length } = wallAxis(g, w);
  const a = g.nodes[w.a]!;
  const extStart = endExtension(g, topo, w, w.a, { x: -d.x, y: -d.y });
  const extEnd = endExtension(g, topo, w, w.b, d);
  const n = { x: -d.y, y: d.x };
  const h = w.thickness / 2;
  const at = (u: number, side: number): Vec2 => ({
    x: a.x + d.x * u + n.x * h * side,
    y: a.y + d.y * u + n.y * h * side,
  });
  const u0 = -extStart;
  const u1 = length + extEnd;
  return {
    wallId,
    origin: a,
    d,
    n,
    length,
    thickness: w.thickness,
    extStart,
    extEnd,
    corners: [at(u0, 1), at(u1, 1), at(u1, -1), at(u0, -1)],
  };
}

export function wallFootprint(g: GraphIn, topo: Topology, wallId: Id): [Vec2, Vec2, Vec2, Vec2] {
  return wallShape(g, topo, wallId).corners;
}

export interface Box2 {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(points: readonly Vec2[]): Box2 {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export const boxesMeet = (a: Box2, b: Box2): boolean =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
