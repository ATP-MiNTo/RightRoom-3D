import type { Vec2 } from '@rp/schema';
import { polyArea, type Poly } from './types';

function pointInPoly(poly: readonly Vec2[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

const anyContains = (polys: readonly Poly[], x: number, y: number): boolean =>
  polys.some((p) => pointInPoly(p, x, y));

function axes(...groups: (readonly Poly[])[]): { xs: number[]; ys: number[] } {
  const xs = new Set<number>();
  const ys = new Set<number>();
  for (const g of groups) {
    for (const p of g) {
      for (const v of p) {
        xs.add(v.x);
        ys.add(v.y);
      }
    }
  }
  const asc = (a: number, b: number) => a - b;
  return { xs: [...xs].sort(asc), ys: [...ys].sort(asc) };
}

/**
 * Traces every boundary loop of a set of grid cells; outer loops come out with positive area and
 * holes with negative area. Orthogonal polygons only: coordinate compression makes every cell
 * either fully in or fully out, so testing cell centres is exact. Rows listed in `cuts` are
 * treated as separate bands: no loop crosses the grid line above that row.
 */
function traceLoops(
  xs: number[],
  ys: number[],
  inside: boolean[],
  cuts: ReadonlySet<number>,
): Poly[] {
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && inside[j * nx + i]!;
  const open = (i: number, j: number, dj: -1 | 1) => !at(i, j + dj) || cuts.has(dj < 0 ? j : j + 1);
  const key = (i: number, j: number) => j * (nx + 1) + i;
  const out = new Map<number, [number, number][]>();
  const add = (i0: number, j0: number, i1: number, j1: number) => {
    const k = key(i0, j0);
    const list = out.get(k);
    if (list) list.push([i1, j1]);
    else out.set(k, [[i1, j1]]);
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      if (!at(i, j)) continue;
      if (open(i, j, -1)) add(i, j, i + 1, j);
      if (!at(i + 1, j)) add(i + 1, j, i + 1, j + 1);
      if (open(i, j, 1)) add(i + 1, j + 1, i, j + 1);
      if (!at(i - 1, j)) add(i, j + 1, i, j);
    }
  }
  const polys: Poly[] = [];
  for (const [startKey, starts] of out) {
    while (starts.length) {
      const first = starts.pop()!;
      const sj = Math.floor(startKey / (nx + 1));
      const si = startKey % (nx + 1);
      const loop: [number, number][] = [[si, sj]];
      let cur = first;
      let prev: [number, number] = [si, sj];
      for (let guard = 0; guard < 4 * (nx + 1) * (ny + 1); guard++) {
        if (cur[0] === si && cur[1] === sj) break;
        loop.push(cur);
        const options = out.get(key(cur[0], cur[1]))!;
        const din = [cur[0] - prev[0], cur[1] - prev[1]] as const;
        let best = 0;
        let bestCross = -Infinity;
        options.forEach((o, idx) => {
          const dout = [o[0] - cur[0], o[1] - cur[1]] as const;
          const c = din[0] * dout[1] - din[1] * dout[0];
          if (c > bestCross) {
            bestCross = c;
            best = idx;
          }
        });
        const next = options.splice(best, 1)[0]!;
        prev = cur;
        cur = next;
      }
      const pts = loop.map(([i, j]) => ({ x: xs[i]!, y: ys[j]! }));
      const simple = pts.filter((p, idx) => {
        const a = pts[(idx + pts.length - 1) % pts.length]!;
        const b = pts[(idx + 1) % pts.length]!;
        return (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x) !== 0;
      });
      if (simple.length >= 4 && polyArea(simple) !== 0) polys.push(simple);
    }
  }
  return polys;
}

/**
 * Hole-free polygons for a set of grid cells. A section with a hole is cut along the horizontal
 * lines through the top and bottom of each hole, so every band is simple and the pieces never
 * overlap.
 */
function tracePolygons(xs: number[], ys: number[], inside: boolean[]): Poly[] {
  const loops = traceLoops(xs, ys, inside, new Set());
  const holes = loops.filter((p) => polyArea(p) < 0);
  if (holes.length === 0) return loops;
  const rowOf = new Map(ys.map((y, j) => [y, j]));
  const cuts = new Set<number>();
  for (const hole of holes) {
    cuts.add(rowOf.get(Math.min(...hole.map((v) => v.y)))!);
    cuts.add(rowOf.get(Math.max(...hole.map((v) => v.y)))!);
  }
  return traceLoops(xs, ys, inside, cuts).filter((p) => polyArea(p) > 0);
}

function combine(
  subjects: readonly Poly[],
  others: readonly Poly[],
  mode: 'subtract' | 'intersect',
): Poly[] {
  if (subjects.length === 0) return [];
  const { xs, ys } = axes(subjects, others);
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const inside: boolean[] = new Array<boolean>(Math.max(0, nx * ny)).fill(false);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const cx = (xs[i]! + xs[i + 1]!) / 2;
      const cy = (ys[j]! + ys[j + 1]!) / 2;
      if (!anyContains(subjects, cx, cy)) continue;
      const hit = anyContains(others, cx, cy);
      inside[j * nx + i] = mode === 'subtract' ? !hit : hit;
    }
  }
  return tracePolygons(xs, ys, inside);
}

/** `poly` minus `cutter`; may split into several polygons or none. */
export const orthoSubtract = (poly: Poly, cutter: Poly): Poly[] =>
  combine([poly], [cutter], 'subtract');

/** `subjects` minus the union of `cutters`. */
export const orthoSubtractAll = (subjects: readonly Poly[], cutters: readonly Poly[]): Poly[] =>
  combine(subjects, cutters, 'subtract');

/** Union of `subjects` clipped to the union of `clippers`. */
export const orthoIntersectAll = (subjects: readonly Poly[], clippers: readonly Poly[]): Poly[] =>
  combine(subjects, clippers, 'intersect');

export function orthoIntersectionArea(a: Poly, b: Poly): number {
  return combine([a], [b], 'intersect').reduce((s, p) => s + polyArea(p), 0);
}

export const orthoOverlap = (a: Poly, b: Poly): boolean =>
  combine([a], [b], 'intersect').length > 0;

export const totalArea = (polys: readonly Poly[]): number =>
  polys.reduce((s, p) => s + Math.abs(polyArea(p)), 0);

export { pointInPoly };
