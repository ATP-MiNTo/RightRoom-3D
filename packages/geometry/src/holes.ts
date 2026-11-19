import type { Rect } from './types';

/** `r` minus `hole`, as up to four rectangles that do not overlap. */
export function subtractRect(r: Rect, hole: Rect): Rect[] {
  const u0 = Math.max(r.u0, hole.u0);
  const u1 = Math.min(r.u1, hole.u1);
  const h0 = Math.max(r.h0, hole.h0);
  const h1 = Math.min(r.h1, hole.h1);
  if (u1 <= u0 || h1 <= h0) return [r];
  const out: Rect[] = [];
  if (r.u0 < u0) out.push({ u0: r.u0, u1: u0, h0: r.h0, h1: r.h1 });
  if (u1 < r.u1) out.push({ u0: u1, u1: r.u1, h0: r.h0, h1: r.h1 });
  if (r.h0 < h0) out.push({ u0, u1, h0: r.h0, h1: h0 });
  if (h1 < r.h1) out.push({ u0, u1, h0: h1, h1: r.h1 });
  return out;
}

export function subtractHoles(r: Rect, holes: readonly Rect[]): Rect[] {
  let rects: Rect[] = [r];
  for (const hole of holes) rects = rects.flatMap((x) => subtractRect(x, hole));
  return rects;
}

/** The values of `at` that fall strictly inside (lo, hi), in order and without repeats. */
const inside = (at: number[], lo: number, hi: number): number[] =>
  [...new Set(at)].filter((v) => v > lo && v < hi).sort((a, b) => a - b);

/** Splits `[lo, hi]` at the cuts, as consecutive spans. */
function spans(lo: number, hi: number, cuts: number[]): [number, number][] {
  const stops = [lo, ...cuts, hi];
  return stops.slice(0, -1).map((s, i) => [s, stops[i + 1]!]);
}

/**
 * Splits rectangles that touch along an edge so each shared edge has a vertex wherever a
 * neighbour's corner meets it. Rectangles cut by holes otherwise leave T-junctions, and the
 * rasterizer can show a hairline there.
 */
export function stitchRects(rects: readonly Rect[]): Rect[] {
  return rects.flatMap((r) => {
    // neighbours across the vertical edges (u = r.u0 or r.u1) cut r at their heights
    const hCuts = rects
      .filter((o) => (o.u1 === r.u0 || o.u0 === r.u1) && o.h1 > r.h0 && o.h0 < r.h1)
      .flatMap((o) => [o.h0, o.h1]);
    return spans(r.h0, r.h1, inside(hCuts, r.h0, r.h1)).flatMap(([h0, h1]) => {
      // neighbours across the horizontal edges cut each span at their u values
      const uCuts = rects
        .filter((o) => (o.h1 === h0 || o.h0 === h1) && o.u1 > r.u0 && o.u0 < r.u1)
        .flatMap((o) => [o.u0, o.u1]);
      return spans(r.u0, r.u1, inside(uCuts, r.u0, r.u1)).map(([u0, u1]) => ({ u0, u1, h0, h1 }));
    });
  });
}
