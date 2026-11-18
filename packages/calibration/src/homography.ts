import { roundMm, type Mm } from '@rp/units';

export interface Pt {
  x: number;
  y: number;
}
export type Quad = [Pt, Pt, Pt, Pt];
/** Row-major 3x3, with the last element 1. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/**
 * The homography that sends `from[i]` to `to[i]` for four point pairs, or null when the points
 * are degenerate (three in a line, or repeated).
 */
export function solveHomography(from: Quad, to: Quad): Mat3 | null {
  // 8 equations, 8 unknowns h0..h7 (h8 = 1), solved by Gaussian elimination with pivoting.
  const a: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i]!;
    const { x: u, y: v } = to[i]!;
    a.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u]);
    a.push([0, 0, 0, x, y, 1, -x * v, -y * v, v]);
  }
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++)
      if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r;
    if (Math.abs(a[pivot]![col]!) < 1e-9) return null;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    const row = a[col]!;
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = a[r]![col]! / row[col]!;
      if (f === 0) continue;
      for (let c = col; c < 9; c++) a[r]![c]! -= f * row[c]!;
    }
  }
  const h = a.map((row, i) => row[8]! / row[i]!);
  return [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1];
}

export function applyHomography(m: Mat3, p: Pt): Pt {
  const w = m[6] * p.x + m[7] * p.y + m[8];
  return { x: (m[0] * p.x + m[1] * p.y + m[2]) / w, y: (m[3] * p.x + m[4] * p.y + m[5]) / w };
}

const cross = (o: Pt, a: Pt, b: Pt): number =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** True for a convex quadrilateral with a visible area, in either winding. */
export function isValidQuad(q: Quad): boolean {
  const signs = [0, 1, 2, 3].map((i) => cross(q[i]!, q[(i + 1) % 4]!, q[(i + 2) % 4]!));
  const positive = signs.every((s) => s > 1e-9);
  const negative = signs.every((s) => s < -1e-9);
  return positive || negative;
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Corners given in 0..1 image coordinates, as pixel positions. */
export function toPixels(corners: readonly Pt[], width: number, height: number): Quad {
  return corners.map((c) => ({ x: c.x * width, y: c.y * height })) as Quad;
}

/**
 * Width over height of the flattened area, estimated from the quad drawn on the photo: the mean
 * of the top and bottom edges over the mean of the left and right edges.
 */
export function quadAspect(corners: Quad, width: number, height: number): number {
  const [tl, tr, br, bl] = toPixels(corners, width, height);
  const horizontal = (dist(tl, tr) + dist(bl, br)) / 2;
  const vertical = (dist(tl, bl) + dist(tr, br)) / 2;
  return vertical > 1e-9 && horizontal > 1e-9 ? horizontal / vertical : 1;
}

/**
 * Real size of the flattened area from a line drawn over a known length. The photo is flattened
 * at the aspect ratio of the quad, the line's two ends are carried into that flat rectangle, and
 * its length there gives the millimetres per unit of height. Null for a degenerate quad or line.
 */
export function sizeFromLine(
  corners: Quad,
  width: number,
  height: number,
  line: { a: Pt; b: Pt; length: Mm },
): { w: Mm; h: Mm } | null {
  const px = toPixels(corners, width, height);
  if (!isValidQuad(px)) return null;
  const aspect = quadAspect(corners, width, height);
  const flat: Quad = [
    { x: 0, y: 0 },
    { x: aspect, y: 0 },
    { x: aspect, y: 1 },
    { x: 0, y: 1 },
  ];
  const m = solveHomography(px, flat);
  if (!m) return null;
  const a = applyHomography(m, { x: line.a.x * width, y: line.a.y * height });
  const b = applyHomography(m, { x: line.b.x * width, y: line.b.y * height });
  const d = dist(a, b);
  if (!(d > 1e-6) || !(line.length > 0)) return null;
  const mmPerUnit = line.length / d;
  const w = roundMm(mmPerUnit * aspect);
  const h = roundMm(mmPerUnit);
  return w > 0 && h > 0 ? { w, h } : null;
}
