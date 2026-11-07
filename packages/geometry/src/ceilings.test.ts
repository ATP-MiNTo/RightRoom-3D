import { describe, expect, it } from 'vitest';
import { applyNewSection, bulkheads, coverageGaps, overlapArea } from './ceilings';
import {
  orthoIntersectAll,
  orthoIntersectionArea,
  orthoOverlap,
  orthoSubtract,
  orthoSubtractAll,
  pointInPoly,
  totalArea,
} from './polyBoolean';
import { polyArea, type Poly } from './types';

const rect = (x0: number, y0: number, x1: number, y1: number): Poly => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** L room 4000 x 4000 with a 2000 x 2000 bite removed from the lower right. */
const L: Poly = [
  { x: 0, y: 0 },
  { x: 4000, y: 0 },
  { x: 4000, y: 2000 },
  { x: 2000, y: 2000 },
  { x: 2000, y: 4000 },
  { x: 0, y: 4000 },
];

describe('polyBoolean', () => {
  it('subtracting a corner leaves an L', () => {
    const r = orthoSubtract(rect(0, 0, 4000, 4000), rect(2000, 2000, 4000, 4000));
    expect(r).toHaveLength(1);
    expect(r[0]).toHaveLength(6);
    expect(totalArea(r)).toBe(12_000_000);
  });

  it('splits into two polygons when the cutter bisects', () => {
    const r = orthoSubtract(rect(0, 0, 3000, 1000), rect(1000, -10, 2000, 1010));
    expect(r).toHaveLength(2);
    expect(totalArea(r)).toBe(2_000_000);
  });

  it('returns nothing when fully covered and the original when disjoint', () => {
    expect(orthoSubtract(rect(0, 0, 10, 10), rect(-5, -5, 20, 20))).toEqual([]);
    expect(totalArea(orthoSubtract(rect(0, 0, 10, 10), rect(50, 50, 60, 60)))).toBe(100);
  });

  it('keeps diagonally touching cells as separate polygons', () => {
    const r = orthoSubtractAll([rect(0, 0, 20, 20)], [rect(0, 10, 10, 20), rect(10, 0, 20, 10)]);
    expect(r).toHaveLength(2);
  });

  it('cuts a ring into hole-free pieces that add up to the remaining area', () => {
    const r = orthoSubtract(rect(0, 0, 30, 30), rect(10, 10, 20, 20));
    expect(r.length).toBeGreaterThan(1);
    for (const piece of r) expect(polyArea(piece)).toBeGreaterThan(0);
    expect(totalArea(r)).toBe(800);
    expect(overlapArea(r)).toBe(0);
    expect(orthoIntersectionArea(rect(10, 10, 20, 20), r[0]!)).toBe(0);
    expect(totalArea(orthoIntersectAll(r, [rect(10, 10, 20, 20)]))).toBe(0);
  });

  it('keeps an island inside a hole and cuts every nested ring', () => {
    const r = orthoSubtractAll([rect(0, 0, 90, 90)], [rect(10, 10, 80, 80)]);
    const withIsland = [...r, rect(30, 30, 60, 60)];
    expect(totalArea(withIsland)).toBe(8100 - 4900 + 900);
    expect(overlapArea(withIsland)).toBe(0);
  });

  it('cuts two holes in one section', () => {
    const r = orthoSubtractAll([rect(0, 0, 100, 40)], [rect(10, 10, 30, 30), rect(60, 5, 80, 35)]);
    expect(totalArea(r)).toBe(4000 - 400 - 600);
    expect(overlapArea(r)).toBe(0);
  });

  it('detects overlap and measures its area', () => {
    expect(orthoOverlap(rect(0, 0, 10, 10), rect(5, 5, 15, 15))).toBe(true);
    expect(orthoOverlap(rect(0, 0, 10, 10), rect(10, 0, 20, 10))).toBe(false);
    expect(orthoIntersectionArea(rect(0, 0, 10, 10), rect(5, 5, 15, 15))).toBe(25);
  });

  it('clips to a region and handles empty input', () => {
    expect(totalArea(orthoIntersectAll([rect(0, 0, 10, 10)], [rect(5, 0, 50, 10)]))).toBe(50);
    expect(orthoSubtractAll([], [rect(0, 0, 1, 1)])).toEqual([]);
  });

  it('does point-in-polygon on an L', () => {
    expect(pointInPoly(L, 1000, 3000)).toBe(true);
    expect(pointInPoly(L, 3000, 3000)).toBe(false);
  });
});

describe('coverage gaps around a covered patch', () => {
  it('reports the ring of room left uncovered around a section in the middle', () => {
    const room = rect(0, 0, 4000, 4000);
    const gaps = coverageGaps([room], [rect(1000, 1000, 3000, 3000)]);
    expect(totalArea(gaps)).toBe(12_000_000);
    expect(overlapArea(gaps)).toBe(0);
  });
});

describe('applyNewSection with a section drawn inside another', () => {
  it('cuts the inner area out of the outer section', () => {
    const outer = rect(0, 0, 4000, 4000);
    const drawn = rect(1000, 1000, 3000, 3000);
    const { updated, removed } = applyNewSection([{ id: 'o', polygon: outer }], drawn);
    expect(removed).toEqual([]);
    const pieces = updated.get('o')!;
    expect(totalArea(pieces)).toBe(12_000_000);
    expect(overlapArea([...pieces, drawn])).toBe(0);
    expect(totalArea([...pieces, drawn])).toBe(16_000_000);
  });
});

describe('bulkheads', () => {
  const tall = rect(0, 0, 4000, 4000);
  const lowArm = rect(2000, 2000, 4000, 4000);
  // The L split into a 2700 body and a 2400 arm along y = 2000
  const body = L;
  const arm: Poly = rect(2000, 2000, 4000, 4000);
  void tall;
  void lowArm;

  it('makes one bulkhead along the full shared edge', () => {
    const bs = bulkheads(
      [
        {
          id: 'a',
          polygon: [
            { x: 0, y: 0 },
            { x: 4000, y: 0 },
            { x: 4000, y: 2000 },
            { x: 0, y: 2000 },
          ],
          height: 2700,
        },
        {
          id: 'b',
          polygon: [
            { x: 0, y: 2000 },
            { x: 2000, y: 2000 },
            { x: 2000, y: 4000 },
            { x: 0, y: 4000 },
          ],
          height: 2400,
        },
      ],
      [],
    );
    expect(bs).toHaveLength(1);
    expect(bs[0]).toMatchObject({ lowMm: 2400, highMm: 2700 });
    const len = Math.hypot(bs[0]!.b.x - bs[0]!.a.x, bs[0]!.b.y - bs[0]!.a.y);
    expect(len).toBe(2000);
    // the step is seen from the taller side (above, y < 2000)
    expect(bs[0]!.normal).toEqual({ x: 0, y: -1 });
  });

  it('is empty when a wall covers the shared edge', () => {
    const sections = [
      { id: 'a', polygon: rect(0, 0, 2000, 4000), height: 2700 },
      { id: 'b', polygon: rect(2000, 0, 4000, 4000), height: 2400 },
    ];
    expect(bulkheads(sections, [])).toHaveLength(1);
    expect(bulkheads(sections, [rect(1950, -50, 2050, 4050)])).toHaveLength(0);
  });

  it('keeps the uncovered ends of a partly walled edge', () => {
    const sections = [
      { id: 'a', polygon: rect(0, 0, 2000, 4000), height: 2700 },
      { id: 'b', polygon: rect(2000, 0, 4000, 4000), height: 2400 },
    ];
    const bs = bulkheads(sections, [rect(1950, 1000, 2050, 2000)]);
    expect(bs).toHaveLength(2);
    expect(bs.reduce((s, b) => s + Math.abs(b.b.y - b.a.y), 0)).toBe(3000);
  });

  it('ignores equal heights and sections that merely share a corner', () => {
    expect(
      bulkheads(
        [
          { id: 'a', polygon: rect(0, 0, 10, 10), height: 2700 },
          { id: 'b', polygon: rect(10, 0, 20, 10), height: 2700 },
        ],
        [],
      ),
    ).toEqual([]);
    expect(
      bulkheads(
        [
          { id: 'a', polygon: rect(0, 0, 10, 10), height: 2700 },
          { id: 'b', polygon: rect(10, 10, 20, 20), height: 2400 },
        ],
        [],
      ),
    ).toEqual([]);
  });

  it('handles horizontal shared edges', () => {
    const bs = bulkheads(
      [
        { id: 'a', polygon: rect(0, 0, 100, 50), height: 2400 },
        { id: 'b', polygon: rect(0, 50, 100, 100), height: 2700 },
      ],
      [],
    );
    expect(bs[0]!.normal).toEqual({ x: 0, y: 1 });
    expect(body).toHaveLength(6);
    expect(arm).toHaveLength(4);
  });
});

describe('coverage and overlap', () => {
  it('reports gaps between rooms and sections', () => {
    const gaps = coverageGaps([L], [rect(0, 0, 4000, 2000)]);
    expect(totalArea(gaps)).toBe(2000 * 2000);
    expect(coverageGaps([L], [L])).toEqual([]);
  });

  it('total section area matches the L with no gaps or overlaps', () => {
    const top = rect(0, 0, 4000, 2000);
    const rest = orthoSubtract(L, top);
    expect(overlapArea([top, ...rest])).toBe(0);
    expect(totalArea([top, ...rest])).toBe(totalArea([L]));
    expect(coverageGaps([L], [top, ...rest])).toEqual([]);
  });
});

describe('applyNewSection', () => {
  it('subtracts the drawn polygon from overlapped sections only', () => {
    const existing = [
      { id: 's1', polygon: L },
      { id: 's2', polygon: rect(10_000, 0, 11_000, 1000) },
    ];
    const { updated, removed } = applyNewSection(existing, rect(0, 0, 4000, 2000));
    expect([...updated.keys()]).toEqual(['s1']);
    expect(totalArea(updated.get('s1')!)).toBe(2000 * 2000);
    expect(removed).toEqual([]);
  });

  it('removes sections that are fully covered', () => {
    const { updated, removed } = applyNewSection(
      [{ id: 's', polygon: rect(10, 10, 20, 20) }],
      rect(0, 0, 100, 100),
    );
    expect(updated.size).toBe(0);
    expect(removed).toEqual(['s']);
  });
});
