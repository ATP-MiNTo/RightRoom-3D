import { polygonMesh } from '@rp/geometry';
import { DoubleSide, FrontSide, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACES } from './LevelGeometry';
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
