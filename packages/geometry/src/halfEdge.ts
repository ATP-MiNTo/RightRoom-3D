import type { Id } from '@rp/schema';
import { incidentWalls, otherEnd } from './graph';
import { polyArea, type GraphIn } from './types';

export interface HalfEdge {
  wallId: Id;
  from: Id;
  to: Id;
}

export interface Face {
  edges: HalfEdge[];
  area: number;
}

const heKey = (h: HalfEdge): string => `${h.wallId}:${h.from}`;

/** Removes dead-end chains: they enclose nothing and would appear twice in a face. */
export function pruneDanglingWalls(g: GraphIn): Set<Id> {
  const inc = incidentWalls(g);
  const degree = new Map<Id, number>();
  for (const [n, ws] of inc) degree.set(n, ws.length);
  const removed = new Set<Id>();
  const queue = [...degree.entries()].filter(([, d]) => d === 1).map(([n]) => n);
  while (queue.length) {
    const n = queue.pop()!;
    if (degree.get(n) !== 1) continue;
    const wid = inc.get(n)!.find((id) => !removed.has(id));
    if (!wid) continue;
    removed.add(wid);
    degree.set(n, 0);
    const other = otherEnd(g.walls[wid]!, n);
    const d = (degree.get(other) ?? 0) - 1;
    degree.set(other, d);
    if (d === 1) queue.push(other);
  }
  return removed;
}

/**
 * Traces every closed face of the wall graph. With raw coordinates and the "turn before the
 * twin" rule, interior faces come out with positive shoelace area and the outer face negative.
 */
export function traceFaces(g: GraphIn): Face[] {
  const pruned = pruneDanglingWalls(g);
  const live: GraphIn = {
    nodes: g.nodes,
    walls: Object.fromEntries(Object.entries(g.walls).filter(([id]) => !pruned.has(id))),
  };
  const inc = incidentWalls(live);

  // Outgoing half-edges per node, sorted by ascending angle.
  const outgoing = new Map<Id, HalfEdge[]>();
  for (const [nodeId, wallIds] of inc) {
    const p = live.nodes[nodeId]!;
    const list: { h: HalfEdge; angle: number }[] = wallIds.map((wid) => {
      const w = live.walls[wid]!;
      const to = otherEnd(w, nodeId);
      const q = live.nodes[to]!;
      return { h: { wallId: wid, from: nodeId, to }, angle: Math.atan2(q.y - p.y, q.x - p.x) };
    });
    list.sort((l, r) => l.angle - r.angle || l.h.wallId.localeCompare(r.h.wallId));
    outgoing.set(
      nodeId,
      list.map((l) => l.h),
    );
  }

  const next = (h: HalfEdge): HalfEdge => {
    const out = outgoing.get(h.to)!;
    const twinIdx = out.findIndex((o) => o.wallId === h.wallId);
    return out[(twinIdx - 1 + out.length) % out.length]!;
  };

  const visited = new Set<string>();
  const faces: Face[] = [];
  for (const outs of outgoing.values()) {
    for (const start of outs) {
      if (visited.has(heKey(start))) continue;
      const edges: HalfEdge[] = [];
      let h = start;
      do {
        visited.add(heKey(h));
        edges.push(h);
        h = next(h);
      } while (heKey(h) !== heKey(start));
      const area = polyArea(edges.map((e) => live.nodes[e.from]!));
      faces.push({ edges, area });
    }
  }
  return faces;
}
