import { describe, expect, it } from 'vitest';
import type { MakerShape } from '@rp/schema';
import {
  bakedDims,
  boundsOfPositions,
  isEmptyResult,
  newMakerShape,
  recentreOffset,
  shapeHeight,
  shapeMatrix,
} from './maker';

const apply = (m: number[], x: number, y: number, z: number) => [
  m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
  m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
  m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
];
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));

describe('shapeMatrix', () => {
  it('translates by the position, in mm', () => {
    close(
      apply(shapeMatrix({ x: 100, y: 250, z: -30 }, { x: 0, y: 0, z: 0 }), 1, 2, 3),
      [101, 252, -27],
    );
  });

  it('yaw follows three.js rotation.y: +90 turns +x towards -z', () => {
    close(apply(shapeMatrix({ x: 0, y: 0, z: 0 }, { x: 0, y: 90, z: 0 }), 1, 0, 0), [0, 0, -1]);
  });

  it('rotates about x then y then z in the three.js XYZ order', () => {
    // Rx(90) maps +y to +z; Rz(90) maps +x to +y. XYZ order means R = Rx * Ry * Rz.
    const m = shapeMatrix({ x: 0, y: 0, z: 0 }, { x: 90, y: 0, z: 90 });
    close(apply(m, 1, 0, 0), [0, 0, 1]);
  });

  it('turns about the shape centre before moving it', () => {
    const m = shapeMatrix({ x: 500, y: 0, z: 0 }, { x: 0, y: 180, z: 0 });
    close(apply(m, 100, 0, 0), [400, 0, 0]);
  });
});

describe('newMakerShape', () => {
  it.each(['box', 'cylinder', 'sphere'] as const)('%s sits on the floor at the origin', (kind) => {
    const s = newMakerShape(kind, 'id1');
    expect(s.kind).toBe(kind);
    expect(s.operation).toBe('add');
    expect(s.position.x).toBe(0);
    expect(s.position.z).toBe(0);
    expect(s.position.y).toBe(shapeHeight(s) / 2);
    expect(Number.isInteger(s.position.y)).toBe(true);
  });

  it('measures height for each kind', () => {
    const box = { ...newMakerShape('box', 'a'), size: { x: 1, y: 70, z: 1 } } as MakerShape;
    expect(shapeHeight(box)).toBe(70);
    expect(shapeHeight({ ...newMakerShape('sphere', 'b'), radius: 25 } as MakerShape)).toBe(50);
    expect(shapeHeight({ ...newMakerShape('cylinder', 'c'), height: 90 } as MakerShape)).toBe(90);
  });
});

describe('bounds, re-centring and dimensions', () => {
  const positions = [100, 0, 50, 900, 400, 850, 500, 200, 100];
  it('reads bounds from positions and from a strided buffer', () => {
    const b = boundsOfPositions(positions)!;
    expect(b.min).toEqual({ x: 100, y: 0, z: 50 });
    expect(b.max).toEqual({ x: 900, y: 400, z: 850 });
    const strided = boundsOfPositions([1, 2, 3, 99, 4, 5, 6, 99], 4)!;
    expect(strided.max).toEqual({ x: 4, y: 5, z: 6 });
    expect(boundsOfPositions([])).toBeNull();
  });

  it('moves the bottom centre of the footprint to the origin', () => {
    const b = boundsOfPositions(positions)!;
    expect(recentreOffset(b)).toEqual({ x: -500, y: 0, z: -450 });
    expect(recentreOffset({ min: { x: 0, y: 30, z: 0 }, max: { x: 10, y: 40, z: 20 } }).y).toBe(
      -30,
    );
  });

  it('gives integer mm dimensions of at least 1', () => {
    expect(bakedDims(boundsOfPositions(positions)!)).toEqual({ w: 800, d: 800, h: 400 });
    expect(bakedDims({ min: { x: 0, y: 0, z: 0 }, max: { x: 0.2, y: 10.6, z: 5.4 } })).toEqual({
      w: 1,
      d: 5,
      h: 11,
    });
  });
});

describe('isEmptyResult', () => {
  const box = boundsOfPositions(positions())!;
  function positions() {
    return [0, 0, 0, 10, 10, 10];
  }
  it('is empty with no triangles or no bounds', () => {
    expect(isEmptyResult([], box)).toBe(true);
    expect(isEmptyResult([0, 1, 2], null)).toBe(true);
  });
  it('is empty when flat on any axis', () => {
    expect(
      isEmptyResult([0, 1, 2], { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 0.1, z: 10 } }),
    ).toBe(true);
  });
  it('is not empty for a solid', () => {
    expect(isEmptyResult([0, 1, 2], box)).toBe(false);
  });
});
