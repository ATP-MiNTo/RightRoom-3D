import { Box3, type Mesh, Vector3, type Object3D } from 'three';
import type { SizeMetres } from '@rp/geometry';

export interface GlbInfo {
  bounds: SizeMetres;
  triangles: number;
}

export const TRIANGLE_LIMIT = 100_000;

/** Reads real bounds (metres) and the triangle count of an embedded .glb. */
export async function inspectGlb(data: ArrayBuffer): Promise<GlbInfo> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().parseAsync(data.slice(0), '');
  return infoOf(gltf.scene);
}

export function infoOf(scene: Object3D): GlbInfo {
  const box = new Box3().setFromObject(scene);
  const size = box.getSize(new Vector3());
  let triangles = 0;
  scene.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry;
    triangles += (g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3;
  });
  return { bounds: { w: size.x, d: size.z, h: size.y }, triangles: Math.round(triangles) };
}
