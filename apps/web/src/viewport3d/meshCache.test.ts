import { describe, expect, it } from 'vitest';
import type { MeshData } from '@rp/geometry';
import type { BuildResponse, LevelMeshes } from '../workers/geometryProtocol';
import { MeshCache } from './meshCache';

const mesh = (): MeshData => ({
  positions: new Float32Array(9),
  normals: new Float32Array(9),
  uvs: new Float32Array(6),
  indices: new Uint32Array([0, 1, 2]),
});
const level = (): LevelMeshes => ({
  floors: mesh(),
  ceilings: mesh(),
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
