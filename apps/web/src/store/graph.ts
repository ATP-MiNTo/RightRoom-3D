import type { GraphIn } from '@rp/geometry';
import type { Project } from '@rp/schema';

const cache = new WeakMap<object, WeakMap<object, GraphIn>>();

/** Geometry-package view of the wall graph; memoised on the identity of the two maps. */
export function graphOf(p: Pick<Project, 'nodes' | 'walls'>): GraphIn {
  let inner = cache.get(p.nodes);
  const hit = inner?.get(p.walls);
  if (hit) return hit;
  const nodes: GraphIn['nodes'] = {};
  for (const n of Object.values(p.nodes)) nodes[n.id] = n.pos;
  const walls: GraphIn['walls'] = {};
  for (const w of Object.values(p.walls)) {
    walls[w.id] = { id: w.id, a: w.startNodeId, b: w.endNodeId, thickness: w.thickness };
  }
  const g = { nodes, walls };
  if (!inner) {
    inner = new WeakMap();
    cache.set(p.nodes, inner);
  }
  inner.set(p.walls, g);
  return g;
}
