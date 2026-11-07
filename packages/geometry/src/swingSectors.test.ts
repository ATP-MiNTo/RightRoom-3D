import { describe, expect, it } from 'vitest';
import { meshArea, mergeMesh, polygonMesh } from './mesh';
import {
  SWING_FLOOR_Y,
  hasFloorSwing,
  swingSector,
  swingSectors,
  type SwingIn,
} from './swingSectors';
import { polyArea } from './types';
import type { GraphIn } from './types';

// a horizontal wall from (1000, 500) to (5000, 500), drawn left to right
const g: GraphIn = {
  nodes: { a: { x: 1000, y: 500 }, b: { x: 5000, y: 500 } },
  walls: { w: { id: 'w', a: 'a', b: 'b', thickness: 100 } },
};
const door = (extra: Partial<SwingIn> = {}): SwingIn => ({
  wallId: 'w',
  kind: 'swingDoor',
  offset: 1000,
  width: 900,
  ...extra,
});

const bounds = (p: { x: number; y: number }[]) => ({
  minX: Math.min(...p.map((q) => q.x)),
  maxX: Math.max(...p.map((q) => q.x)),
  minY: Math.min(...p.map((q) => q.y)),
  maxY: Math.max(...p.map((q) => q.y)),
});

describe('swingSector', () => {
  it('is a quarter circle fan from the hinge', () => {
    const p = swingSector({ x: 0, y: 0 }, { x: 1, y: 0 }, 1, 1, 1000);
    expect(p[0]).toEqual({ x: 0, y: 0 });
    expect(p[1]!.x).toBeCloseTo(1000, 6);
    expect(p[1]!.y).toBeCloseTo(0, 6);
    expect(p.at(-1)!.x).toBeCloseTo(0, 6);
    expect(p.at(-1)!.y).toBeCloseTo(1000, 6);
    for (const q of p.slice(1)) expect(Math.hypot(q.x, q.y)).toBeCloseTo(1000, 6);
    expect(Math.abs(polyArea(p))).toBeCloseTo((Math.PI * 1000 * 1000) / 4, -4);
  });
});

describe('swingSectors', () => {
  it('sweeps 90 degrees from the hinge on the swing side of a swing door', () => {
    // hinge left, opens "in" (the -n side, which is up on screen for this wall)
    const [s] = swingSectors(g, [door()]);
    expect(s![0]).toEqual({ x: 2000, y: 500 });
    const b = bounds(s!);
    expect(b.minX).toBeCloseTo(2000, 6);
    expect(b.maxX).toBeCloseTo(2900, 6);
    expect(b.maxY).toBeCloseTo(500, 6);
    expect(b.minY).toBeCloseTo(500 - 900, 6);
  });

  it('puts the hinge on the right jamb and the sector on the out side', () => {
    const [s] = swingSectors(g, [door({ hinge: 'right', swing: 'out' })]);
    expect(s![0]).toEqual({ x: 2900, y: 500 });
    const b = bounds(s!);
    expect(b.minX).toBeCloseTo(2000, 6);
    expect(b.maxX).toBeCloseTo(2900, 6);
    expect(b.minY).toBeCloseTo(500, 6);
    expect(b.maxY).toBeCloseTo(1400, 6);
  });

  it('makes one sector per leaf of a double door, each as wide as its leaf', () => {
    const sectors = swingSectors(g, [
      door({ kind: 'doubleDoor', width: 1600, activeLeaf: 'left', leafSplit: 75 }),
    ]);
    expect(sectors).toHaveLength(2);
    expect(sectors[0]![0]).toEqual({ x: 2000, y: 500 });
    expect(sectors[1]![0]).toEqual({ x: 3600, y: 500 });
    expect(bounds(sectors[0]!).maxX - bounds(sectors[0]!).minX).toBeCloseTo(1200, 6);
    expect(bounds(sectors[1]!).maxX - bounds(sectors[1]!).minX).toBeCloseTo(400, 6);
    // the end leaf folds back over the opening
    expect(bounds(sectors[1]!).minX).toBeCloseTo(3200, 6);
    expect(bounds(sectors[1]!).maxX).toBeCloseTo(3600, 6);
  });

  it('leaves out windows, sliding doors and unknown walls', () => {
    const kinds = ['casementWindow', 'fixedWindow', 'slidingWindow', 'slidingDoor'] as const;
    expect(
      swingSectors(
        g,
        kinds.map((kind) => door({ kind })),
      ),
    ).toEqual([]);
    expect(swingSectors(g, [door({ wallId: 'missing' })])).toEqual([]);
    expect(hasFloorSwing('swingDoor') && hasFloorSwing('doubleDoor')).toBe(true);
    expect(hasFloorSwing('casementWindow')).toBe(false);
  });

  it('builds a mesh 2 mm above the floor, facing up', () => {
    const polys = swingSectors(g, [door()]);
    const mesh = mergeMesh(polys.map((p) => polygonMesh(p, SWING_FLOOR_Y, 'up')));
    expect(mesh.indices.length).toBeGreaterThan(0);
    for (let i = 1; i < mesh.positions.length; i += 3)
      expect(mesh.positions[i]).toBeCloseTo(0.002, 6);
    for (let i = 1; i < mesh.normals.length; i += 3) expect(mesh.normals[i]).toBe(1);
    expect(meshArea(mesh)).toBeCloseTo((Math.PI * 0.9 * 0.9) / 4, 2);
  });
});
