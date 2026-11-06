import type { Id, Vec2 } from '@rp/schema';
import { MIN_WALL_LENGTH } from './constants';
import { wallAxis } from './graph';
import type { GraphIn, GraphWall } from './types';

export interface GraphPatch {
  nodes: Record<Id, Vec2>;
  walls: Record<Id, GraphWall>;
}

const dist1 = (a: Vec2, b: Vec2): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * Adds a chain of walls through `points` (already snapped to axes). Points within a wall's
 * snap distance of an existing node reuse that node; the new nodes and walls are returned
 * without mutating the input. `ids` supplies fresh ids.
 */
export function addWallChain(
  g: GraphIn,
  points: readonly Vec2[],
  thickness: number,
  ids: () => Id,
): GraphPatch & { wallIds: Id[]; nodeIds: Id[] } {
  const nodes: Record<Id, Vec2> = {};
  const walls: Record<Id, GraphWall> = {};
  const nodeIds: Id[] = [];
  const wallIds: Id[] = [];
  const all = (): [Id, Vec2][] => [...Object.entries(g.nodes), ...Object.entries(nodes)];
  for (const p of points) {
    const existing = all().find(([, q]) => q.x === p.x && q.y === p.y);
    if (existing) nodeIds.push(existing[0]);
    else {
      const id = ids();
      nodes[id] = { x: p.x, y: p.y };
      nodeIds.push(id);
    }
  }
  for (let i = 0; i + 1 < nodeIds.length; i++) {
    const a = nodeIds[i]!;
    const b = nodeIds[i + 1]!;
    if (a === b) continue;
    const pa = nodes[a] ?? g.nodes[a]!;
    const pb = nodes[b] ?? g.nodes[b]!;
    if (dist1(pa, pb) < MIN_WALL_LENGTH) continue;
    const dup = [...Object.values(g.walls), ...Object.values(walls)].some(
      (w) => (w.a === a && w.b === b) || (w.a === b && w.b === a),
    );
    if (dup) continue;
    const id = ids();
    walls[id] = { id, a, b, thickness };
    wallIds.push(id);
  }
  return { nodes, walls, wallIds, nodeIds };
}

/** Splits a wall at the point on its centre line, creating two walls that share a new node. */
export function splitWallAt(
  g: GraphIn,
  wallId: Id,
  p: Vec2,
  newNodeId: Id,
  newWallId: Id,
): { node: Vec2; shortened: GraphWall; added: GraphWall; u: number } | null {
  const w = g.walls[wallId];
  if (!w) return null;
  const { d, length } = wallAxis(g, w);
  const a = g.nodes[w.a]!;
  const u = (p.x - a.x) * d.x + (p.y - a.y) * d.y;
  if (u < MIN_WALL_LENGTH || u > length - MIN_WALL_LENGTH) return null;
  const node = { x: a.x + d.x * u, y: a.y + d.y * u };
  return {
    node,
    shortened: { ...w, b: newNodeId },
    added: { id: newWallId, a: newNodeId, b: w.b, thickness: w.thickness },
    u,
  };
}

export function wallsAtNode(g: GraphIn, nodeId: Id): Id[] {
  return Object.values(g.walls)
    .filter((w) => w.a === nodeId || w.b === nodeId)
    .map((w) => w.id);
}

/** Nodes no wall touches any more, after walls were removed. */
export function orphanNodes(g: GraphIn, removedWalls: ReadonlySet<Id>): Id[] {
  const used = new Set<Id>();
  for (const w of Object.values(g.walls)) {
    if (removedWalls.has(w.id)) continue;
    used.add(w.a);
    used.add(w.b);
  }
  return Object.keys(g.nodes).filter((id) => !used.has(id));
}
