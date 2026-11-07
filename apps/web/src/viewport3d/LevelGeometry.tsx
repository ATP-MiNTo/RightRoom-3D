import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { DoubleSide, Group, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three';
import { useSceneVersion } from './geometryClient';
import { meshCache, toGeometry } from './meshCache';

export const SURFACES = {
  wall: { name: 'walls', material: { color: '#e8e2d6', roughness: 0.9 } },
  trim: { name: 'trim', material: { color: '#f8f6f0', roughness: 0.6 } },
  glass: {
    name: 'glass',
    material: {
      color: '#9fc6e0',
      roughness: 0.1,
      transparent: true,
      opacity: 0.3,
      side: DoubleSide,
      depthWrite: false,
    },
  },
  floor: { name: 'floors', material: { color: '#b49a78', roughness: 0.8, side: DoubleSide } },
  ceiling: { name: 'ceilings', material: { color: '#f4f4f2', roughness: 1 } },
  bulkhead: { name: 'bulkheads', material: { color: '#ece9e2', roughness: 1, side: DoubleSide } },
} as const;

type SurfaceKey = keyof typeof SURFACES;
const KEYS = Object.keys(SURFACES) as SurfaceKey[];

/** One mesh per material for the whole level; geometry is swapped in as chunks arrive. */
function createSurfaces(): { group: Group; meshes: Record<SurfaceKey, Mesh> } {
  const group = new Group();
  const meshes = {} as Record<SurfaceKey, Mesh>;
  for (const key of KEYS) {
    const { name, material } = SURFACES[key];
    const mesh = new Mesh(undefined, new MeshStandardMaterial(material));
    mesh.name = name;
    group.add(mesh);
    meshes[key] = mesh;
  }
  return { group, meshes };
}

/** Swaps new geometry into a mesh and frees the old buffers. */
function setGeometry(mesh: Mesh, next: BufferGeometry | null): void {
  const old = mesh.geometry;
  mesh.geometry = next ?? new (old.constructor as new () => BufferGeometry)();
  old.dispose();
}

/**
 * Walls, trim, glass, floors, ceilings and bulkheads. Chunks come from the worker; this
 * component only swaps buffers and asks for a frame.
 */
export function LevelGeometry() {
  const invalidate = useThree((s) => s.invalidate);
  const version = useSceneVersion((s) => s.version);
  const [surfaces] = useState(createSurfaces);

  useEffect(() => {
    const { meshes } = surfaces;
    const tri = (m: { indices: Uint32Array }) => m.indices.length > 0;
    for (const kind of ['wall', 'trim', 'glass'] as const) {
      const merged = meshCache.merged(kind);
      setGeometry(meshes[kind], tri(merged) ? toGeometry(merged) : null);
    }
    const level = meshCache.level;
    setGeometry(meshes.floor, level && tri(level.floors) ? toGeometry(level.floors) : null);
    setGeometry(meshes.ceiling, level && tri(level.ceilings) ? toGeometry(level.ceilings) : null);
    setGeometry(
      meshes.bulkhead,
      level && tri(level.bulkheads) ? toGeometry(level.bulkheads) : null,
    );
    invalidate();
  }, [version, invalidate, surfaces]);

  useEffect(
    () => () => {
      for (const mesh of Object.values(surfaces.meshes)) {
        mesh.geometry.dispose();
        (mesh.material as MeshStandardMaterial).dispose();
      }
    },
    [surfaces],
  );

  return <primitive object={surfaces.group} />;
}
