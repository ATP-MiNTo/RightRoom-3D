import { describe, expect, it } from 'vitest';
import { interiorPoint, pointInPolygon } from './interiorPoint';

const rect = [
  { x: 0, y: 0 },
  { x: 4000, y: 0 },
  { x: 4000, y: 3000 },
  { x: 0, y: 3000 },
];
// L shape whose bounding-box centre (3000, 3000) is in the notch
const ell = [
  { x: 0, y: 0 },
  { x: 6000, y: 0 },
  { x: 6000, y: 1000 },
  { x: 1000, y: 1000 },
  { x: 1000, y: 6000 },
  { x: 0, y: 6000 },
];

describe('interiorPoint', () => {
  it('uses the bounding-box centre when it is inside', () => {
    expect(interiorPoint(rect)).toEqual({ x: 2000, y: 1500 });
  });

  it('finds a point inside an L whose bounding-box centre is outside', () => {
    expect(pointInPolygon(ell, 3000, 3000)).toBe(false);
    const p = interiorPoint(ell);
    expect(pointInPolygon(ell, p.x, p.y)).toBe(true);
  });

  it('works for the L in every orientation', () => {
    for (const [sx, sy] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const) {
      const poly = ell.map((q) => ({ x: q.x * sx, y: q.y * sy }));
      const p = interiorPoint(poly);
      expect(pointInPolygon(poly, p.x, p.y)).toBe(true);
    }
  });

  it('falls back to the bounding-box centre for a degenerate polygon', () => {
    expect(
      interiorPoint([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ]),
    ).toEqual({ x: 50, y: 0 });
  });
});
