// @vitest-environment node
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import type { MakerShape } from '@rp/schema';
import { newMakerShape } from '@rp/geometry';

// Vite turns the `?url` import into a served path; under Node the solver needs the file itself.
vi.mock('manifold-3d/manifold.wasm?url', () => ({
  default: createRequire(import.meta.url).resolve('manifold-3d/manifold.wasm'),
}));

import { solveShapes } from './csg';

const box = (id: string, over: Partial<MakerShape> = {}): MakerShape =>
  ({
    ...newMakerShape('box', id),
    size: { x: 800, y: 400, z: 800 },
    position: { x: 0, y: 200, z: 0 },
    ...over,
  }) as MakerShape;
const hole = (id: string, height = 1000, y = 200): MakerShape => ({
  ...(newMakerShape('cylinder', id) as Extract<MakerShape, { kind: 'cylinder' }>),
  radius: 100,
  height,
  position: { x: 0, y, z: 0 },
  operation: 'subtract',
  color: '#cc4444',
});

const triangles = (p: Float32Array) => p.length / 9;

describe('solveShapes', () => {
  it('unions added shapes and reports mm bounds', async () => {
    const solid = (await solveShapes([
      box('a'),
      box('b', { position: { x: 600, y: 200, z: 0 }, color: '#00ff00' }),
    ]))!;
    expect(solid.bounds.min).toEqual({ x: -400, y: 0, z: -400 });
    expect(solid.bounds.max).toEqual({ x: 1000, y: 400, z: 400 });
    expect(solid.runs.map((r) => r.color).sort()).toEqual(['#00ff00', '#c8a27a']);
  });

  it('cuts a hole through the middle of a box with a subtraction', async () => {
    const solid = (await solveShapes([box('a'), hole('h')]))!;
    expect(solid.bounds.max.x - solid.bounds.min.x).toBeCloseTo(800, 3);
    expect(solid.bounds.max.y - solid.bounds.min.y).toBeCloseTo(400, 3);
    const colors = solid.runs.map((r) => r.color);
    // the walls of the hole carry the subtracting shape's colour
    expect(colors).toContain('#cc4444');
    const solid0 = (await solveShapes([box('a')]))!;
    const body = solid.runs.find((r) => r.color === '#c8a27a')!;
    expect(triangles(body.positions)).toBeGreaterThan(triangles(solid0.runs[0]!.positions));
  });

  it('makes a recess when the cut does not go through', async () => {
    const cut = hole('h', 200, 400);
    const solid = (await solveShapes([box('a'), cut]))!;
    expect(solid.bounds.max.y).toBeCloseTo(400, 3);
  });

  it('handles a cut that shares a face with the body (coplanar)', async () => {
    const cut = hole('h', 200, 300);
    expect(await solveShapes([box('a'), cut])).not.toBeNull();
  });

  it('applies a rotation and a sphere', async () => {
    const turned = (await solveShapes([
      {
        ...box('a'),
        rotation: { x: 0, y: 90, z: 0 },
        size: { x: 1000, y: 100, z: 200 },
      } as MakerShape,
    ]))!;
    expect(turned.bounds.max.x - turned.bounds.min.x).toBeCloseTo(200, 3);
    expect(turned.bounds.max.z - turned.bounds.min.z).toBeCloseTo(1000, 3);
    const ball = (await solveShapes([newMakerShape('sphere', 's')]))!;
    expect(ball.bounds.max.y - ball.bounds.min.y).toBeCloseTo(400, 1);
  });

  it('stands a cylinder along y', async () => {
    const solid = (await solveShapes([newMakerShape('cylinder', 'c')]))!;
    expect(solid.bounds.max.y - solid.bounds.min.y).toBeCloseTo(400, 3);
    expect(solid.bounds.max.x - solid.bounds.min.x).toBeCloseTo(400, 1);
  });

  it('is empty when everything is subtracted, and a lone subtraction does nothing', async () => {
    const big: MakerShape = {
      ...box('big', { operation: 'subtract' }),
      size: { x: 900, y: 500, z: 900 },
    } as MakerShape;
    expect(await solveShapes([box('a'), big])).toBeNull();
    expect(await solveShapes([hole('h')])).toBeNull();
    expect(await solveShapes([])).toBeNull();
    expect((await solveShapes([hole('h'), box('a')]))!.bounds.max.y).toBeCloseTo(400, 3);
  });
});
