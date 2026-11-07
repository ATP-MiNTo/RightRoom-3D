import { describe, expect, it } from 'vitest';
import type { SwingIn } from '@rp/geometry';
import { buildScene } from './geometryCore';
import type { SceneSlice } from './geometryProtocol';

const scene = (swings: SwingIn[]): SceneSlice => ({
  nodes: {
    a: { x: 0, y: 0 },
    b: { x: 4000, y: 0 },
    c: { x: 4000, y: 3000 },
    d: { x: 0, y: 3000 },
  },
  walls: {
    w0: { id: 'w0', a: 'a', b: 'b', thickness: 100 },
    w1: { id: 'w1', a: 'b', b: 'c', thickness: 100 },
    w2: { id: 'w2', a: 'c', b: 'd', thickness: 100 },
    w3: { id: 'w3', a: 'd', b: 'a', thickness: 100 },
  },
  faces: {},
  openings: {},
  sections: [],
  swings,
});

const door = (extra: Partial<SwingIn> = {}): SwingIn => ({
  wallId: 'w0',
  kind: 'swingDoor',
  offset: 1000,
  width: 900,
  ...extra,
});

const build = (swings: SwingIn[]) =>
  buildScene({ requestId: 1, wallIds: [], level: true, swings: false, scene: scene(swings) });

describe('door swings in the level build', () => {
  it('builds no swing mesh without doors', () => {
    expect(build([]).swings!.indices).toHaveLength(0);
  });

  it('builds a sector 2 mm above the floor for a swing door', () => {
    const swings = build([door()]).swings!;
    expect(swings.indices.length).toBeGreaterThan(0);
    const ys = new Set<number>();
    for (let i = 1; i < swings.positions.length; i += 3) ys.add(swings.positions[i]!);
    expect([...ys].map((y) => Math.round(y * 1000))).toEqual([2]);
  });

  it('builds two sectors for a double door', () => {
    const one = build([door()]).swings!.indices.length;
    const two = build([door({ kind: 'doubleDoor', width: 1600 })]).swings!.indices.length;
    expect(two).toBe(2 * one);
  });

  it('rebuilds only the swing mesh when just swings are requested', () => {
    const res = buildScene({
      requestId: 1,
      wallIds: [],
      level: false,
      swings: true,
      scene: scene([door()]),
    });
    expect(res.level).toBeNull();
    expect(res.swings!.indices.length).toBeGreaterThan(0);
  });

  it('builds nothing for either when neither is requested', () => {
    const res = buildScene({
      requestId: 1,
      wallIds: [],
      level: false,
      swings: false,
      scene: scene([door()]),
    });
    expect(res.level).toBeNull();
    expect(res.swings).toBeNull();
  });
});
