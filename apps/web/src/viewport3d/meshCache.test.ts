import { describe, expect, it } from 'vitest';
import type { MeshData, WallChunk } from '@rp/geometry';
import type { BuildResponse, LevelMeshes } from '../workers/geometryProtocol';
import { MeshCache } from './meshCache';

const mesh = (): MeshData => ({
  positions: new Float32Array(9),
  normals: new Float32Array(9),
  uvs: new Float32Array(6),
  indices: new Uint32Array([0, 1, 2]),
});
const level = (): LevelMeshes => ({
  floors: { none: mesh() },
  ceilings: { none: mesh() },
  bulkheads: mesh(),
  report: {
    bulkheadCount: 0,
    bulkheadLength: 0,
    gapArea: 0,
    overlapArea: 0,
    gapCount: 0,
    overlapCount: 0,
  },
});
const res = (p: Partial<BuildResponse>): BuildResponse => ({
  requestId: 1,
  walls: [],
  level: null,
  swings: null,
  errors: [],
  ...p,
});

describe('MeshCache swings', () => {
  it('replaces only the swing mesh when a response carries swings without a level', () => {
    const cache = new MeshCache();
    cache.apply(res({ level: level(), swings: mesh() }), []);
    const firstLevel = cache.level;
    const firstSwings = cache.swings;
    cache.apply(res({ swings: mesh() }), []);
    expect(cache.level).toBe(firstLevel);
    expect(cache.swings).not.toBe(firstSwings);
    cache.apply(res({ walls: [] }), []);
    expect(cache.swings).not.toBeNull();
  });

  it('clears both on reset', () => {
    const cache = new MeshCache();
    cache.apply(res({ level: level(), swings: mesh() }), []);
    cache.reset();
    expect(cache.level).toBeNull();
    expect(cache.swings).toBeNull();
  });
});

const chunk = (wallId: string, groups: string[], glass: string[] = []): WallChunk => ({
  wallId,
  wall: Object.fromEntries(groups.map((g) => [g, mesh()])),
  trim: mesh(),
  hardware: mesh(),
  glass: Object.fromEntries(glass.map((g) => [g, mesh()])),
  panes: glass.map((g) => ({
    min: { x: 0, y: 900, z: 0 },
    max: { x: 1000, y: 2100, z: 6 },
    bucket: Number(g),
  })),
  pieces: [],
});

describe('MeshCache walls by material', () => {
  it('merges the chunks of all walls into one mesh per material id', () => {
    const cache = new MeshCache();
    cache.apply(
      res({ walls: [chunk('a', ['none', 'paint']), chunk('b', ['none']), chunk('c', ['paint'])] }),
      [],
    );
    const merged = cache.mergedWalls();
    expect(Object.keys(merged).sort()).toEqual(['none', 'paint']);
    expect(merged['none']!.indices).toHaveLength(6);
    expect(merged['paint']!.indices).toHaveLength(6);
    // cached until the next apply
    expect(cache.mergedWalls()).toBe(merged);
  });

  it('drops a group when the last wall using it is rebuilt without it', () => {
    const cache = new MeshCache();
    cache.apply(res({ walls: [chunk('a', ['none', 'paint']), chunk('b', ['none'])] }), []);
    cache.apply(res({ walls: [chunk('a', ['none'])] }), []);
    expect(Object.keys(cache.mergedWalls())).toEqual(['none']);
  });

  it('forgets removed walls and clears on reset', () => {
    const cache = new MeshCache();
    cache.apply(res({ walls: [chunk('a', ['paint']), chunk('b', ['none'])] }), []);
    cache.apply(res({}), ['a']);
    expect(Object.keys(cache.mergedWalls())).toEqual(['none']);
    cache.reset();
    expect(cache.mergedWalls()).toEqual({});
  });
});

describe('MeshCache glass by opacity', () => {
  it('merges the panes of all walls into one mesh per opacity bucket', () => {
    const cache = new MeshCache();
    cache.apply(
      res({
        walls: [chunk('a', [], ['0', '50']), chunk('b', [], ['0']), chunk('c', ['none'], [])],
      }),
      [],
    );
    const merged = cache.mergedGlass();
    expect(Object.keys(merged).sort()).toEqual(['0', '50']);
    expect(merged['0']!.indices).toHaveLength(6);
    expect(merged['50']!.indices).toHaveLength(3);
    expect(cache.mergedGlass()).toBe(merged);
  });

  it('drops a bucket when the last window using it changes, and clears on reset', () => {
    const cache = new MeshCache();
    cache.apply(res({ walls: [chunk('a', [], ['0', '50']), chunk('b', [], ['0'])] }), []);
    cache.apply(res({ walls: [chunk('a', [], ['0'])] }), []);
    expect(Object.keys(cache.mergedGlass())).toEqual(['0']);
    cache.apply(res({}), ['a']);
    expect(Object.keys(cache.mergedGlass())).toEqual(['0']);
    cache.reset();
    expect(cache.mergedGlass()).toEqual({});
  });

  it('lists every pane of the level, cached until the next update', () => {
    const cache = new MeshCache();
    cache.apply(res({ walls: [chunk('a', [], ['0', '50']), chunk('b', [], ['75'])] }), []);
    const panes = cache.panes();
    expect(panes.map((p) => p.bucket).sort((x, y) => x - y)).toEqual([0, 50, 75]);
    expect(cache.panes()).toBe(panes);
    cache.apply(res({}), ['b']);
    expect(cache.panes().map((p) => p.bucket)).toEqual([0, 50]);
    cache.reset();
    expect(cache.panes()).toEqual([]);
  });
});
