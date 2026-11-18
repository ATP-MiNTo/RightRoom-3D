import { polygonMesh } from '@rp/geometry';
import { DoubleSide, FrontSide, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { SURFACES, createSurfaces, useSwingVisibility } from './LevelGeometry';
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

describe('level surface shadows', () => {
  const { meshes } = createSurfaces();

  it('lets glass and the door swing overlay neither cast nor receive, so light passes through windows', () => {
    for (const key of ['glass', 'swing'] as const) {
      expect(meshes[key].castShadow, key).toBe(false);
      expect(meshes[key].receiveShadow, key).toBe(false);
    }
  });

  it('makes walls, trim, ceilings and bulkheads cast and receive, so nothing lights through them', () => {
    for (const key of ['wall', 'trim', 'ceiling', 'bulkhead'] as const) {
      expect(meshes[key].castShadow, key).toBe(true);
      expect(meshes[key].receiveShadow, key).toBe(true);
    }
  });

  it('lets floors receive only: nothing lies under them, and casting would cause acne', () => {
    expect(meshes.floor.castShadow).toBe(false);
    expect(meshes.floor.receiveShadow).toBe(true);
  });
});
