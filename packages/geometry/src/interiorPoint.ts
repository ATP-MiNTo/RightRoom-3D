import type { Vec2 } from '@rp/schema';

/** Even-odd point-in-polygon test. */
export function pointInPolygon(poly: readonly Vec2[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/**
 * A point inside the polygon, rounded to `step` mm: the bounding-box centre when it is inside,
 * otherwise the middle of the widest stretch of a horizontal scanline through that centre.
 * Falls back to the bounding-box centre for a degenerate polygon.
 */
export function interiorPoint(poly: readonly Vec2[], step = 10): Vec2 {
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const snap = (v: number) => Math.round(v / step) * step;
  const accept = (x: number, y: number): Vec2 | null => {
    for (const p of [
      { x: snap(x), y: snap(y) },
      { x: Math.round(x), y: Math.round(y) },
    ])
      if (pointInPolygon(poly, p.x, p.y)) return p;
    return null;
  };
  const centre = accept(cx, cy);
  if (centre) return centre;
  const crossings: number[] = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > cy !== b.y > cy) crossings.push(a.x + ((cy - a.y) * (b.x - a.x)) / (b.y - a.y));
  }
  crossings.sort((p, q) => p - q);
  let best: Vec2 | null = null;
  let widest = -1;
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const width = crossings[i + 1]! - crossings[i]!;
    const p = accept((crossings[i]! + crossings[i + 1]!) / 2, cy);
    if (p && width > widest) {
      widest = width;
      best = p;
    }
  }
  return best ?? { x: snap(cx), y: snap(cy) };
}
