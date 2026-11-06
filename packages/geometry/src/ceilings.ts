import type { Id, Vec2 } from '@rp/schema';
import type { Mm } from '@rp/units';
import { orthoIntersectionArea, orthoSubtractAll, pointInPoly, totalArea } from './polyBoolean';
import type { Poly } from './types';

export interface SectionIn {
  id: Id;
  polygon: Poly;
  height: Mm;
}

export interface Bulkhead {
  a: Vec2;
  b: Vec2;
  lowMm: Mm;
  highMm: Mm;
  /** Unit normal pointing into the higher section, the side from which the step is seen. */
  normal: Vec2;
}

interface AxisEdge {
  vertical: boolean;
  /** x for vertical edges, y for horizontal ones. */
  at: number;
  lo: number;
  hi: number;
}

function axisEdges(poly: Poly): AxisEdge[] {
  const edges: AxisEdge[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (a.x === b.x && a.y !== b.y)
      edges.push({ vertical: true, at: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) });
    else if (a.y === b.y && a.x !== b.x)
      edges.push({ vertical: false, at: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x) });
  }
  return edges;
}

/** Removes the parts of [lo, hi] covered by any interval in `cuts`. */
function subtractIntervals(
  lo: number,
  hi: number,
  cuts: readonly [number, number][],
): [number, number][] {
  let pieces: [number, number][] = [[lo, hi]];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [p0, p1] of pieces) {
      if (c1 <= p0 || c0 >= p1) next.push([p0, p1]);
      else {
        if (c0 > p0) next.push([p0, c0]);
        if (c1 < p1) next.push([c1, p1]);
      }
    }
    pieces = next;
  }
  return pieces;
}

/**
 * Vertical faces between sections of different height: the shared collinear edge of each pair,
 * minus whatever a wall footprint already covers.
 */
export function bulkheads(
  sections: readonly SectionIn[],
  wallFootprints: readonly Poly[],
): Bulkhead[] {
  const footBoxes = wallFootprints.map((f) => ({
    minX: Math.min(...f.map((p) => p.x)),
    maxX: Math.max(...f.map((p) => p.x)),
    minY: Math.min(...f.map((p) => p.y)),
    maxY: Math.max(...f.map((p) => p.y)),
  }));
  const edges = sections.map((s) => axisEdges(s.polygon));
  const result: Bulkhead[] = [];
  for (let i = 0; i < sections.length; i++) {
    for (let j = i + 1; j < sections.length; j++) {
      const si = sections[i]!;
      const sj = sections[j]!;
      if (si.height === sj.height) continue;
      const [low, high] = si.height < sj.height ? [si, sj] : [sj, si];
      for (const ea of edges[i]!) {
        for (const eb of edges[j]!) {
          if (ea.vertical !== eb.vertical || ea.at !== eb.at) continue;
          const lo = Math.max(ea.lo, eb.lo);
          const hi = Math.min(ea.hi, eb.hi);
          if (hi <= lo) continue;
          const cuts: [number, number][] = footBoxes
            .filter((b) =>
              ea.vertical ? b.minX < ea.at && ea.at < b.maxX : b.minY < ea.at && ea.at < b.maxY,
            )
            .map((b) => (ea.vertical ? [b.minY, b.maxY] : [b.minX, b.maxX]));
          for (const [p0, p1] of subtractIntervals(lo, hi, cuts)) {
            const a: Vec2 = ea.vertical ? { x: ea.at, y: p0 } : { x: p0, y: ea.at };
            const b: Vec2 = ea.vertical ? { x: ea.at, y: p1 } : { x: p1, y: ea.at };
            const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            const n: Vec2 = ea.vertical ? { x: 1, y: 0 } : { x: 0, y: 1 };
            const towardHigh = pointInPoly(high.polygon, mid.x + n.x * 0.25, mid.y + n.y * 0.25);
            result.push({
              a,
              b,
              lowMm: low.height,
              highMm: high.height,
              normal: towardHigh ? n : { x: 0 - n.x, y: 0 - n.y },
            });
          }
        }
      }
    }
  }
  return result;
}

/** Parts of the rooms that no ceiling section covers. */
export const coverageGaps = (roomPolys: readonly Poly[], sections: readonly Poly[]): Poly[] =>
  orthoSubtractAll(roomPolys, sections);

/** Total overlap area between every pair of sections (should always be zero). */
export function overlapArea(sections: readonly Poly[]): number {
  let area = 0;
  for (let i = 0; i < sections.length; i++) {
    for (let j = i + 1; j < sections.length; j++)
      area += orthoIntersectionArea(sections[i]!, sections[j]!);
  }
  return area;
}

/**
 * Sections after a new one is drawn: the new polygon is subtracted from every existing section
 * it touches. Ids survive; sections that vanish are reported as removed.
 */
export function applyNewSection(
  existing: readonly { id: Id; polygon: Poly }[],
  drawn: Poly,
): { updated: Map<Id, Poly[]>; removed: Id[] } {
  const updated = new Map<Id, Poly[]>();
  const removed: Id[] = [];
  for (const s of existing) {
    const rest = orthoSubtractAll([s.polygon], [drawn]);
    if (totalArea(rest) === totalArea([s.polygon])) continue;
    if (rest.length === 0) removed.push(s.id);
    else updated.set(s.id, rest);
  }
  return { updated, removed };
}
