import type { Id } from '@rp/schema';
import { wallAxis } from './graph';
import { wallShape, type Topology } from './footprints';
import type { GraphIn } from './types';

export interface OpeningBounds {
  /** Wall-axis position (mm from the host wall's start node) of the face on the start side. */
  start: number;
  /** The same for the face on the end side. */
  end: number;
}

/**
 * The faces an opening's gaps are measured to, as positions along the host wall's axis (u = 0 at
 * its start node, increasing towards its end).
 *
 * In each direction the walk follows the collinear chain of walls across nodes until a node that
 * has a perpendicular wall. The face is that node's position, moved by half the perpendicular
 * wall's thickness (the thickest one, if several) towards the opening. A split node with no
 * perpendicular wall is passed through. With no crossing, the face is the free end of the chain,
 * offset by the end extension `wallShape` gives that wall.
 */
export function openingBounds(g: GraphIn, topo: Topology, wallId: Id): OpeningBounds {
  const host = g.walls[wallId]!;
  const hostAxis = wallAxis(g, host);
  const length = hostAxis.length;
  const walk = (dir: 1 | -1): number => {
    let wall = host;
    // the node we leave through, as a position along the host axis
    let nodeId = dir === 1 ? host.b : host.a;
    let at = dir === 1 ? length : 0;
    const seen = new Set<Id>([host.id]);
    for (;;) {
      const incident = (topo.get(nodeId) ?? []).map((id) => g.walls[id]!);
      const across = incident.filter(
        (w) => w.id !== wall.id && wallAxis(g, w).horizontal !== hostAxis.horizontal,
      );
      if (across.length > 0) {
        const half = Math.max(...across.map((w) => w.thickness / 2));
        return at - dir * half;
      }
      const next = incident.find((w) => w.id !== wall.id && !seen.has(w.id));
      if (!next) {
        // free end: the footprint reaches past the node by this wall's end extension
        const shape = wallShape(g, topo, wall.id);
        return at + dir * (wall.b === nodeId ? shape.extEnd : shape.extStart);
      }
      seen.add(next.id);
      at += dir * wallAxis(g, next).length;
      nodeId = next.a === nodeId ? next.b : next.a;
      wall = next;
    }
  };
  return { start: walk(-1), end: walk(1) };
}

export interface OpeningGaps {
  /** From the start-side edge of the opening to the face on the start side. */
  leftGap: number;
  /** From the end-side edge of the opening to the face on the end side. */
  rightGap: number;
}

/** The two gaps of an opening at `offset` with `width`, in mm. */
export function openingGaps(
  g: GraphIn,
  topo: Topology,
  wallId: Id,
  offset: number,
  width: number,
): OpeningGaps {
  const b = openingBounds(g, topo, wallId);
  return { leftGap: offset - b.start, rightGap: b.end - (offset + width) };
}

/** The offset that gives the opening `gap` mm between its start-side edge and the start face. */
export function offsetFromLeftGap(g: GraphIn, topo: Topology, wallId: Id, gap: number): number {
  return openingBounds(g, topo, wallId).start + gap;
}

/** The offset that gives the opening `gap` mm between its end-side edge and the end face. */
export function offsetFromRightGap(
  g: GraphIn,
  topo: Topology,
  wallId: Id,
  gap: number,
  width: number,
): number {
  return openingBounds(g, topo, wallId).end - gap - width;
}
