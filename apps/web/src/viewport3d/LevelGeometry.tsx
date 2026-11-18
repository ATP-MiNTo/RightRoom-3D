import { useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { useUiStore } from '../store/uiStore';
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
  // Pale amber areas on the floor where doors swing. Amber reads against both light and dark
  // floors; depthWrite stays off so the translucent areas never hide what is under them.
  swing: {
    name: 'door swings',
    material: {
      color: '#f5a623',
      roughness: 1,
      transparent: true,
      opacity: 0.25,
      side: DoubleSide,
      depthWrite: false,
    },
  },
} as const;

type SurfaceKey = keyof typeof SURFACES;
const KEYS = Object.keys(SURFACES) as SurfaceKey[];

const NO_CAST: ReadonlySet<SurfaceKey> = new Set(['glass', 'floor', 'swing']);
const NO_RECEIVE: ReadonlySet<SurfaceKey> = new Set(['glass', 'swing']);

/** Shows or hides a mesh without touching its geometry. */
function setVisible(mesh: Mesh, visible: boolean): void {
  mesh.visible = visible;
}

/**
 * Shows or hides the door swing mesh with the per-device toggle. Only visibility changes: the
 * geometry is not rebuilt, and one frame is requested.
 */
export function useSwingVisibility(mesh: Mesh, invalidate: () => void): void {
  const show = useUiStore((s) => s.doorSwings);
  useEffect(() => {
    setVisible(mesh, show);
    invalidate();
  }, [mesh, show, invalidate]);
}

/** One mesh per material for the whole level; geometry is swapped in as chunks arrive. */
export function createSurfaces(): { group: Group; meshes: Record<SurfaceKey, Mesh> } {
  const group = new Group();
  const meshes = {} as Record<SurfaceKey, Mesh>;
  for (const key of KEYS) {
    const { name, material } = SURFACES[key];
    const mesh = new Mesh(undefined, new MeshStandardMaterial(material));
    mesh.name = name;
    // Glass lets light through and the door swing overlay is not a surface; floors only receive,
    // as nothing lies under them.
    mesh.castShadow = !NO_CAST.has(key);
    mesh.receiveShadow = !NO_RECEIVE.has(key);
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
  const seen = useRef<{ level: unknown; swings: unknown }>({ level: null, swings: null });

  useEffect(() => {
    const { meshes } = surfaces;
    const tri = (m: { indices: Uint32Array }) => m.indices.length > 0;
    for (const kind of ['wall', 'trim', 'glass'] as const) {
      const merged = meshCache.merged(kind);
      setGeometry(meshes[kind], tri(merged) ? toGeometry(merged) : null);
    }
    // floors, ceilings and bulkheads are swapped only when a new level build arrived, and the
    // door swings only when a new swing mesh did
    const level = meshCache.level;
    if (seen.current.level !== level) {
      seen.current.level = level;
      setGeometry(meshes.floor, level && tri(level.floors) ? toGeometry(level.floors) : null);
      setGeometry(meshes.ceiling, level && tri(level.ceilings) ? toGeometry(level.ceilings) : null);
      setGeometry(
        meshes.bulkhead,
        level && tri(level.bulkheads) ? toGeometry(level.bulkheads) : null,
      );
    }
    const swings = meshCache.swings;
    if (seen.current.swings !== swings) {
      seen.current.swings = swings;
      setGeometry(meshes.swing, swings && tri(swings) ? toGeometry(swings) : null);
    }
    invalidate();
  }, [version, invalidate, surfaces]);

  useSwingVisibility(surfaces.meshes.swing, invalidate);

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
