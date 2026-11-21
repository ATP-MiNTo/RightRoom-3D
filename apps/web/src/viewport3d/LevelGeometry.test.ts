import { polygonMesh } from '@rp/geometry';
import {
  BackSide,
  DoubleSide,
  FrontSide,
  Mesh,
  ShaderChunk,
  MeshStandardMaterial,
  Raycaster,
  Vector3,
} from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { createColorMaterial, createDefaultCalibration } from '@rp/schema';
import { NO_MATERIAL } from '@rp/geometry';
import { useMaterials } from '../store/materialStore';
import {
  GLASS_SHADOW_NORMAL_BIAS,
  SURFACES,
  createSurfaces,
  restyleGroups,
  syncGroups,
  useSwingVisibility,
} from './LevelGeometry';
import { useUiStore } from '../store/uiStore';
import { toGeometry } from './meshCache';

const room = [
  { x: 0, y: 0 },
  { x: 0, y: 1000 },
  { x: 2000, y: 1000 },
  { x: 2000, y: 0 },
];

const hits = (mesh: Mesh, fromY: number, dirY: number): boolean => {
  mesh.updateMatrixWorld();
  const ray = new Raycaster(new Vector3(1, fromY, 0.5), new Vector3(0, dirY, 0));
  return ray.intersectObject(mesh).length > 0;
};

describe('level surface materials', () => {
  it('draws floors from both sides and ceilings from below only', () => {
    expect(SURFACES.floor.material.side).toBe(DoubleSide);
    expect('side' in SURFACES.ceiling.material).toBe(false);
  });

  it('shows the floor when viewed from below', () => {
    const geometry = toGeometry(polygonMesh(room, 0, 'up'));
    const floor = new Mesh(geometry, new MeshStandardMaterial(SURFACES.floor.material));
    expect(hits(floor, -1, 1)).toBe(true);
    expect(hits(floor, 1, -1)).toBe(true);

    const oneSided = new Mesh(geometry, new MeshStandardMaterial({ side: FrontSide }));
    expect(hits(oneSided, -1, 1)).toBe(false);
  });

  it('hides the ceiling from above and shows it from below', () => {
    const ceiling = new Mesh(
      toGeometry(polygonMesh(room, 2700, 'down')),
      new MeshStandardMaterial(SURFACES.ceiling.material),
    );
    expect(hits(ceiling, 4, -1)).toBe(false);
    expect(hits(ceiling, 1, 1)).toBe(true);
  });
});

describe('door swing surface', () => {
  it('is a pale translucent amber that does not write depth', () => {
    const m = SURFACES.swing.material;
    expect(m.transparent).toBe(true);
    expect(m.opacity).toBeCloseTo(0.25, 2);
    expect(m.depthWrite).toBe(false);
    expect(m.color).toBe('#f5a623');
  });

  it('follows the Door swings toggle by visibility alone', () => {
    const mesh = new Mesh(toGeometry(polygonMesh(room, 2, 'up')));
    const geometry = mesh.geometry;
    const invalidate = vi.fn();
    useUiStore.getState().setDoorSwings(true);
    renderHook(() => useSwingVisibility(mesh, invalidate));
    expect(mesh.visible).toBe(true);
    const frames = invalidate.mock.calls.length;
    act(() => useUiStore.getState().setDoorSwings(false));
    expect(mesh.visible).toBe(false);
    expect(invalidate.mock.calls.length).toBe(frames + 1);
    act(() => useUiStore.getState().setDoorSwings(true));
    expect(mesh.visible).toBe(true);
    // flipping never rebuilds: the same geometry stays in the mesh
    expect(mesh.geometry).toBe(geometry);
  });
});

describe('material groups', () => {
  const quad = (y = 0) => polygonMesh(room, y, 'up');
  const hex = (mesh: Mesh) => `#${(mesh.material as MeshStandardMaterial).color.getHexString()}`;
  const meshes = (s: ReturnType<typeof createSurfaces>, surface: 'wall' | 'floor' | 'ceiling') => [
    ...s.groups[surface].values(),
  ];

  beforeEach(() => {
    useMaterials
      .getState()
      .set([
        createColorMaterial('red', 'Red', '#ff0000', 0.2),
        createColorMaterial('blue', 'Blue', '#0000ff', 0.4),
      ]);
  });

  it('draws one mesh per material id, not per room', () => {
    const s = createSurfaces();
    syncGroups(s, 'floor', { [NO_MATERIAL]: quad(), red: quad(), blue: quad() });
    expect(meshes(s, 'floor')).toHaveLength(3);
    expect(s.group.children.filter((c) => c.name.startsWith('floors'))).toHaveLength(3);
  });

  it('colours a group from the library and the unassigned one from the surface default', () => {
    const s = createSurfaces();
    syncGroups(s, 'wall', { [NO_MATERIAL]: quad(), red: quad() });
    expect(hex(s.groups.wall.get(NO_MATERIAL)!)).toBe(SURFACES.wall.material.color);
    expect(hex(s.groups.wall.get('red')!)).toBe('#ff0000');
    expect((s.groups.wall.get('red')!.material as MeshStandardMaterial).roughness).toBeCloseTo(0.2);
  });

  it('uses the default colour for a material that is not in the library', () => {
    const s = createSurfaces();
    syncGroups(s, 'ceiling', { deleted: quad() });
    expect(hex(s.groups.ceiling.get('deleted')!)).toBe(SURFACES.ceiling.material.color);
  });

  it('draws a photo material as the flat fallback colour', () => {
    useMaterials.getState().set([
      {
        id: 'photo',
        name: 'Tile',
        roughness: 0.3,
        source: {
          kind: 'photo',
          originalAssetId: 'a',
          albedoAssetId: 'b',
          realSize: { w: 600, h: 600 },
          tiling: 'repeat',
          calibration: createDefaultCalibration(),
        },
      },
    ]);
    const s = createSurfaces();
    syncGroups(s, 'floor', { photo: quad() });
    expect(hex(s.groups.floor.get('photo')!)).toBe('#cccccc');
  });

  it('keeps meshes for groups that stay and swaps only their geometry', () => {
    const s = createSurfaces();
    syncGroups(s, 'wall', { red: quad() });
    const mesh = s.groups.wall.get('red')!;
    const old = mesh.geometry;
    const dispose = vi.spyOn(old, 'dispose');
    syncGroups(s, 'wall', { red: quad(1000) });
    expect(s.groups.wall.get('red')).toBe(mesh);
    expect(mesh.geometry).not.toBe(old);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('removes and disposes the mesh of a group that disappeared', () => {
    const s = createSurfaces();
    syncGroups(s, 'floor', { red: quad(), blue: quad() });
    const gone = s.groups.floor.get('blue')!;
    const geometry = vi.spyOn(gone.geometry, 'dispose');
    const material = vi.spyOn(gone.material as MeshStandardMaterial, 'dispose');
    syncGroups(s, 'floor', { red: quad() });
    expect(s.groups.floor.has('blue')).toBe(false);
    expect(s.group.children).not.toContain(gone);
    expect(geometry).toHaveBeenCalledOnce();
    expect(material).toHaveBeenCalledOnce();
    // an empty mesh counts as gone too
    syncGroups(s, 'floor', { red: { ...quad(), indices: new Uint32Array() } });
    expect(s.groups.floor.size).toBe(0);
  });

  it('follows colour and roughness edits without touching geometry', () => {
    const s = createSurfaces();
    syncGroups(s, 'wall', { red: quad() });
    const mesh = s.groups.wall.get('red')!;
    const geometry = mesh.geometry;
    useMaterials
      .getState()
      .set([
        createColorMaterial('red', 'Red', '#00ff00', 0.8),
        createColorMaterial('blue', 'Blue', '#0000ff'),
      ]);
    restyleGroups(s);
    expect(hex(mesh)).toBe('#00ff00');
    expect((mesh.material as MeshStandardMaterial).roughness).toBeCloseTo(0.8);
    expect(mesh.geometry).toBe(geometry);
    // a deleted material falls back to the surface colour
    useMaterials.getState().set([]);
    restyleGroups(s);
    expect(hex(mesh)).toBe(SURFACES.wall.material.color);
  });
});

describe('level surface shadows', () => {
  const s = createSurfaces();
  const quad = () => polygonMesh(room, 0, 'up');
  syncGroups(s, 'wall', { [NO_MATERIAL]: quad() });
  syncGroups(s, 'floor', { [NO_MATERIAL]: quad() });
  syncGroups(s, 'ceiling', { [NO_MATERIAL]: quad() });
  const first = (surface: 'wall' | 'floor' | 'ceiling') => [...s.groups[surface].values()][0]!;

  it('lets thin glass receive shadows but not cast them, so light passes through the hole yet does not light a shaded pane', () => {
    const pane = createSurfaces();
    syncGroups(pane, 'glass', { '0': quad() });
    const [clear] = pane.groups.glass.values();
    expect(clear!.castShadow).toBe(false);
    expect(clear!.receiveShadow).toBe(true);
  });

  it('keeps glass dull and dark so it does not read as a bright patch', () => {
    const m = SURFACES.glass.material;
    expect(m.metalness).toBe(0);
    expect(m.roughness).toBeGreaterThanOrEqual(0.3);
    expect(m.opacity).toBeLessThanOrEqual(0.3);
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return ((n >> 16) + ((n >> 8) & 255) + (n & 255)) / 3;
    };
    expect(lum(m.color)).toBeLessThan(lum('#9fc6e0'));
  });

  it('lets the door swing overlay neither cast nor receive', () => {
    expect(s.fixed.swing.castShadow).toBe(false);
    expect(s.fixed.swing.receiveShadow).toBe(false);
  });

  it('makes walls, trim, ceilings and bulkheads cast and receive, so nothing lights through them', () => {
    for (const mesh of [first('wall'), first('ceiling'), s.fixed.trim, s.fixed.bulkhead]) {
      expect(mesh.castShadow, mesh.name).toBe(true);
      expect(mesh.receiveShadow, mesh.name).toBe(true);
    }
  });

  it('lets floors receive only: nothing lies under them, and casting would cause acne', () => {
    expect(first('floor').castShadow).toBe(false);
    expect(first('floor').receiveShadow).toBe(true);
  });
});

describe('window glass groups', () => {
  const quad = () => polygonMesh(room, 0, 'up');
  const group = (s: ReturnType<typeof createSurfaces>, key: string) => s.groups.glass.get(key)!;
  const material = (s: ReturnType<typeof createSurfaces>, key: string) =>
    group(s, key).material as MeshStandardMaterial;

  it('makes one mesh and material per opacity bucket, lazily, and removes an emptied bucket', () => {
    const s = createSurfaces();
    expect([...s.groups.glass.keys()]).toEqual([]);
    syncGroups(s, 'glass', { '0': quad(), '50': quad(), '100': quad() });
    expect([...s.groups.glass.keys()].sort()).toEqual(['0', '100', '50']);
    expect(material(s, '0')).not.toBe(material(s, '50'));
    const dropped = group(s, '50');
    const spy = vi.spyOn(dropped.geometry, 'dispose');
    syncGroups(s, 'glass', { '0': quad(), '100': quad() });
    expect([...s.groups.glass.keys()].sort()).toEqual(['0', '100']);
    expect(spy).toHaveBeenCalled();
    expect(s.group.children).toContain(group(s, '0'));
    expect(s.group.children).not.toContain(dropped);
  });

  it('keeps the existing mesh when a bucket is synced again', () => {
    const s = createSurfaces();
    syncGroups(s, 'glass', { '30': quad() });
    const first = group(s, '30');
    syncGroups(s, 'glass', { '30': quad() });
    expect(group(s, '30')).toBe(first);
  });

  it('maps the bucket to the pane opacity: 0.3 clear, solid at 100', () => {
    const s = createSurfaces();
    syncGroups(s, 'glass', { '0': quad(), '50': quad(), '100': quad() });
    expect(material(s, '0').opacity).toBeCloseTo(0.3, 9);
    expect(material(s, '50').opacity).toBeCloseTo(0.65, 9);
    expect(material(s, '100').opacity).toBeCloseTo(1, 9);
    expect(material(s, '0').transparent).toBe(true);
  });

  it('writes depth only for a solid pane', () => {
    const s = createSurfaces();
    syncGroups(s, 'glass', { '0': quad(), '95': quad(), '100': quad() });
    expect(material(s, '0').depthWrite).toBe(false);
    expect(material(s, '95').depthWrite).toBe(false);
    expect(material(s, '100').depthWrite).toBe(true);
  });

  it('casts a dithered shadow in proportion to opacity from bucket 5 on, and always receives', () => {
    const s = createSurfaces();
    const keys = ['0', '25', '45', '50', '75', '100'];
    syncGroups(s, 'glass', Object.fromEntries(keys.map((k) => [k, quad()])));
    expect(keys.map((k) => group(s, k).castShadow)).toEqual([false, true, true, true, true, true]);
    expect(group(s, '0').customDepthMaterial).toBeUndefined();
    for (const k of keys.slice(1)) {
      const depth = group(s, k).customDepthMaterial!;
      expect(depth.userData.glassOpacity).toBeCloseTo(Number(k) / 100, 9);
      expect(group(s, k).customDistanceMaterial).toBeDefined();
    }
    for (const k of keys) expect(group(s, k).receiveShadow).toBe(true);
  });

  it('never lets a pane shadow itself: far faces in the shadow pass and a lookup clear of the pane', () => {
    const s = createSurfaces();
    syncGroups(s, 'glass', { '0': quad(), '50': quad(), '100': quad() });
    for (const k of ['0', '50', '100']) {
      const m = material(s, k);
      expect(m.shadowSide).toBe(BackSide);
      const shader = {
        vertexShader: '#include <shadowmap_vertex>',
        fragmentShader: '',
        uniforms: {},
      } as unknown as Parameters<typeof m.onBeforeCompile>[0];
      m.onBeforeCompile(shader, undefined as never);
      expect(shader.vertexShader).not.toContain('#include');
      const lookups = ShaderChunk.shadowmap_vertex.split('.shadowNormalBias').length - 1;
      expect(lookups).toBeGreaterThan(0);
      expect(
        shader.vertexShader.split(`.shadowNormalBias + ${GLASS_SHADOW_NORMAL_BIAS.toFixed(3)}`),
      ).toHaveLength(lookups + 1);
      expect(m.customProgramCacheKey()).toBe('glassReceiver');
    }
    // more than the widest shadow filter (the sun's 60 mm soft edge) reaches
    expect(GLASS_SHADOW_NORMAL_BIAS).toBeGreaterThan(0.06);
  });

  it('disposes the shadow materials with the pane group', () => {
    const s = createSurfaces();
    syncGroups(s, 'glass', { '50': quad() });
    const depth = group(s, '50').customDepthMaterial!;
    const distance = group(s, '50').customDistanceMaterial!;
    const spyDepth = vi.spyOn(depth, 'dispose');
    const spyDistance = vi.spyOn(distance, 'dispose');
    syncGroups(s, 'glass', {});
    expect(spyDepth).toHaveBeenCalled();
    expect(spyDistance).toHaveBeenCalled();
  });

  it('is not restyled from the materials library', () => {
    const s = createSurfaces();
    syncGroups(s, 'glass', { '50': quad() });
    const before = material(s, '50').opacity;
    restyleGroups(s);
    expect(material(s, '50').opacity).toBe(before);
  });

  it('draws door knobs in a metal tone of their own', () => {
    expect(SURFACES.hardware.material.color).not.toBe(SURFACES.trim.material.color);
    expect(createSurfaces().fixed.hardware.castShadow).toBe(true);
  });
});
