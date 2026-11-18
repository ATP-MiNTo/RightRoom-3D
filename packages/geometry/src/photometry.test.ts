import { describe, expect, it } from 'vitest';
import { illuminanceBelow, intensityCd, MIN_CONE_DEG } from './photometry';
import { planeHeightAt } from './ceilingPlane';

describe('intensityCd', () => {
  it('spreads a point lamp over the full sphere', () => {
    expect(intensityCd({ shape: 'point' }, 1600)).toBeCloseTo(1600 / (4 * Math.PI), 9);
  });
  it('concentrates a cone into its solid angle', () => {
    const half = (45 / 2) * (Math.PI / 180);
    expect(intensityCd({ shape: 'cone', beamDeg: 45 }, 500)).toBeCloseTo(
      500 / (2 * Math.PI * (1 - Math.cos(half))),
      9,
    );
  });
  it('counts a very narrow beam as the minimum width', () => {
    expect(intensityCd({ shape: 'cone', beamDeg: 10 }, 500)).toBe(
      intensityCd({ shape: 'cone', beamDeg: MIN_CONE_DEG }, 500),
    );
  });
  it('is zero for a strip', () => {
    expect(intensityCd({ shape: 'strip', lengthM: 1 }, 800)).toBe(0);
  });
});

describe('illuminanceBelow', () => {
  it('follows the inverse square law', () => {
    const a = illuminanceBelow({ shape: 'point' }, 1600, 2);
    const b = illuminanceBelow({ shape: 'point' }, 1600, 4);
    expect(a / b).toBeCloseTo(4, 9);
  });
  it('gives 1600 lm at 2 m about 32 lux', () => {
    expect(illuminanceBelow({ shape: 'point' }, 1600, 2)).toBeCloseTo(31.83, 1);
  });
  it('is far stronger under a spot than under a point lamp of the same lumens', () => {
    const spot = illuminanceBelow({ shape: 'cone', beamDeg: 45 }, 500, 2.5);
    const point = illuminanceBelow({ shape: 'point' }, 500, 2.5);
    expect(spot).toBeGreaterThan(point * 5);
  });
  it('divides a strip lumens over its patch of floor and grows as it shortens', () => {
    const long = illuminanceBelow({ shape: 'strip', lengthM: 4 }, 800, 2);
    const short = illuminanceBelow({ shape: 'strip', lengthM: 1 }, 800, 2);
    expect(short).toBeCloseTo(800 / ((1 + 4) * 4), 9);
    expect(short).toBeGreaterThan(long);
  });
  it('stays finite at zero height', () => {
    expect(Number.isFinite(illuminanceBelow({ shape: 'point' }, 800, 0))).toBe(true);
  });
});

describe('planeHeightAt', () => {
  it('reads a level plane at its height everywhere', () => {
    const pts = [
      { x: 0, y: 2400, z: 0 },
      { x: 1000, y: 2400, z: 0 },
      { x: 0, y: 2400, z: 1000 },
    ] as const;
    expect(planeHeightAt(pts, 500, 700)).toBeCloseTo(2400, 9);
    expect(planeHeightAt(pts, -3000, 9000)).toBeCloseTo(2400, 9);
  });
  it('slopes along x', () => {
    const pts = [
      { x: 0, y: 2000, z: 0 },
      { x: 4000, y: 3000, z: 0 },
      { x: 0, y: 2000, z: 3000 },
    ] as const;
    expect(planeHeightAt(pts, 2000, 1500)).toBeCloseTo(2500, 9);
    expect(planeHeightAt(pts, 4000, 3000)).toBeCloseTo(3000, 9);
  });
  it('slopes along z and does not depend on the order of the points', () => {
    const a = { x: 0, y: 2000, z: 0 };
    const b = { x: 1000, y: 2000, z: 0 };
    const c = { x: 0, y: 2600, z: 2000 };
    const h = planeHeightAt([a, b, c], 300, 1000);
    expect(h).toBeCloseTo(2300, 9);
    expect(planeHeightAt([c, a, b], 300, 1000)).toBeCloseTo(2300, 9);
  });
  it('has no height for a vertical or collinear plane', () => {
    expect(
      planeHeightAt(
        [
          { x: 0, y: 0, z: 0 },
          { x: 1000, y: 0, z: 0 },
          { x: 0, y: 2000, z: 0 },
        ],
        10,
        10,
      ),
    ).toBeNull();
    expect(
      planeHeightAt(
        [
          { x: 0, y: 0, z: 0 },
          { x: 1, y: 1, z: 1 },
          { x: 2, y: 2, z: 2 },
        ],
        0,
        0,
      ),
    ).toBeNull();
  });
});
