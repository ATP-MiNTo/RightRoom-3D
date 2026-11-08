import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Material,
} from 'three';
import { toMetres } from '@rp/units';
import type { Vec3 } from '@rp/schema';
import type { MakerSolid } from './csg';

/**
 * The solid as three.js objects, one mesh and one material per colour. This is the mm -> metres
 * boundary: `offset` (mm) is added first, so the bake can put the bottom centre at the origin.
 * Triangles are not indexed, so normals come out flat.
 */
export function buildSolidGroup(solid: MakerSolid, offset: Vec3 = { x: 0, y: 0, z: 0 }): Group {
  const group = new Group();
  for (const run of solid.runs) {
    const src = run.positions;
    const out = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      out[i] = toMetres(src[i]! + offset.x);
      out[i + 1] = toMetres(src[i + 1]! + offset.y);
      out[i + 2] = toMetres(src[i + 2]! + offset.z);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(out, 3));
    geometry.computeVertexNormals();
    const material = new MeshStandardMaterial({ color: run.color, roughness: 0.85, metalness: 0 });
    const mesh = new Mesh(geometry, material);
    mesh.name = run.color;
    group.add(mesh);
  }
  return group;
}

export function disposeGroup(group: Group): void {
  group.traverse((o) => {
    if (o instanceof Mesh) {
      const mesh = o as Mesh<BufferGeometry, Material>;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  });
}
