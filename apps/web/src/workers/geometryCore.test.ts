import { describe, expect, it } from 'vitest';
import type { MeshData, SwingIn } from '@rp/geometry';
import { buildScene, groupByMaterial, transferablesOf } from './geometryCore';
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

describe('surfaces grouped by material', () => {
  const square = scene([]);
  // two rooms side by side sharing the wall x = 4000
  const twoRooms = (): SceneSlice => ({
    nodes: {
      a: { x: 0, y: 0 },
      b: { x: 4000, y: 0 },
      c: { x: 4000, y: 3000 },
      d: { x: 0, y: 3000 },
      e: { x: 8000, y: 0 },
      f: { x: 8000, y: 3000 },
    },
    walls: {
      w0: { id: 'w0', a: 'a', b: 'b', thickness: 100 },
      w1: { id: 'w1', a: 'b', b: 'c', thickness: 100 },
      w2: { id: 'w2', a: 'c', b: 'd', thickness: 100 },
      w3: { id: 'w3', a: 'd', b: 'a', thickness: 100 },
      w4: { id: 'w4', a: 'b', b: 'e', thickness: 100 },
      w5: { id: 'w5', a: 'e', b: 'f', thickness: 100 },
      w6: { id: 'w6', a: 'f', b: 'c', thickness: 100 },
    },
    faces: {},
    openings: {},
    sections: [],
    swings: [],
  });
  const keyOf = (ids: string[]) => [...ids].sort().join('|');
  const levelOf = (scene: SceneSlice) =>
    buildScene({ requestId: 1, wallIds: [], level: true, swings: false, scene }).level!;

  it('puts every floor and ceiling in one unassigned group without materials', () => {
    const scene = twoRooms();
    scene.sections = [
      {
        id: 's1',
        polygon: [
          { x: 0, y: 0 },
          { x: 4000, y: 0 },
          { x: 4000, y: 3000 },
          { x: 0, y: 3000 },
        ],
        height: 2700,
      },
      {
        id: 's2',
        polygon: [
          { x: 4000, y: 0 },
          { x: 8000, y: 0 },
          { x: 8000, y: 3000 },
          { x: 4000, y: 3000 },
        ],
        height: 2700,
      },
    ];
    const level = levelOf(scene);
    expect(Object.keys(level.floors)).toEqual(['none']);
    expect(Object.keys(level.ceilings)).toEqual(['none']);
  });

  it('groups floors by the material of their room, one draw group per material', () => {
    const scene = twoRooms();
    const left = keyOf(['w0', 'w1', 'w2', 'w3']);
    scene.floorMaterials = { [left]: 'oak' };
    const level = levelOf(scene);
    expect(Object.keys(level.floors).sort()).toEqual(['none', 'oak']);
    expect(level.floors['oak']!.indices.length).toBeGreaterThan(0);
    // both rooms on the same material share one group
    const right = keyOf(['w1', 'w4', 'w5', 'w6']);
    scene.floorMaterials = { [left]: 'oak', [right]: 'oak' };
    expect(Object.keys(levelOf(scene).floors)).toEqual(['oak']);
  });

  it('groups ceiling sections by material id', () => {
    const scene = square;
    const poly = (x: number) => [
      { x, y: 0 },
      { x: x + 1000, y: 0 },
      { x: x + 1000, y: 1000 },
      { x, y: 1000 },
    ];
    const withSections: SceneSlice = {
      ...scene,
      sections: [
        { id: 's1', polygon: poly(0), height: 2700, materialId: 'paint' },
        { id: 's2', polygon: poly(1000), height: 2700, materialId: 'paint' },
        { id: 's3', polygon: poly(2000), height: 2400 },
      ],
    };
    const level = levelOf(withSections);
    expect(Object.keys(level.ceilings).sort()).toEqual(['none', 'paint']);
    // two sections, one group: 2 quads of 2 triangles
    expect(level.ceilings['paint']!.indices).toHaveLength(12);
    expect(level.ceilings['none']!.indices).toHaveLength(6);
  });

  it('builds the face materials of requested walls into their own groups', () => {
    const scene: SceneSlice = {
      ...square,
      faceMaterials: { w0: { right: 'paint' }, w1: { left: 'paint', right: 'tile' } },
    };
    const res = buildScene({
      requestId: 1,
      wallIds: ['w0', 'w1', 'w2'],
      level: false,
      swings: false,
      scene,
    });
    const keys = (id: string) => Object.keys(res.walls.find((c) => c.wallId === id)!.wall).sort();
    expect(keys('w0')).toEqual(['none', 'paint']);
    expect(keys('w1')).toEqual(['none', 'paint', 'tile']);
    expect(keys('w2')).toEqual(['none']);
  });

  it('lists every group buffer as transferable', () => {
    const scene: SceneSlice = { ...twoRooms(), floorMaterials: { x: 'oak' } };
    scene.floorMaterials = { [keyOf(['w0', 'w1', 'w2', 'w3'])]: 'oak' };
    scene.faceMaterials = { w0: { right: 'paint' } };
    const res = buildScene({ requestId: 1, wallIds: ['w0'], level: true, swings: true, scene });
    const buffers = transferablesOf(res);
    const groups =
      Object.keys(res.walls[0]!.wall).length +
      Object.keys(res.level!.floors).length +
      Object.keys(res.level!.ceilings).length;
    // wall groups, floor groups, ceiling groups, trim, hardware, bulkheads and swings (a scene with no window has no glass group): 4 buffers each
    expect(buffers).toHaveLength((groups + 4) * 4);
  });
});

describe('groupByMaterial', () => {
  it('merges meshes with the same key and defaults to the unassigned group', () => {
    const tri = (): MeshData => ({
      positions: new Float32Array(9),
      normals: new Float32Array(9),
      uvs: new Float32Array(6),
      indices: new Uint32Array([0, 1, 2]),
    });
    const groups = groupByMaterial(
      [{ k: 'a' }, { k: undefined }, { k: 'a' }, { k: undefined }, { k: undefined }],
      (i) => i.k,
      tri,
    );
    expect(Object.keys(groups).sort()).toEqual(['a', 'none']);
    expect(groups['a']!.indices).toHaveLength(6);
    expect(groups['none']!.indices).toHaveLength(9);
    expect(groupByMaterial([], () => undefined, tri)).toEqual({});
  });
});
