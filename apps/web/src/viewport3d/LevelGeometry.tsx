import { useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { NO_MATERIAL, type MeshData } from '@rp/geometry';
import { materialColorHex, useMaterials } from '../store/materialStore';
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

/** Surfaces drawn as one mesh per material id: wall faces, floors and ceiling sections. */
const GROUPED = ['wall', 'floor', 'ceiling'] as const;
type GroupedKey = (typeof GROUPED)[number];
/** Surfaces drawn as a single mesh each. */
const FIXED = ['trim', 'glass', 'bulkhead', 'swing'] as const;
type FixedKey = (typeof FIXED)[number];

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

export interface Surfaces {
  group: Group;
  fixed: Record<FixedKey, Mesh>;
  /** Per grouped surface, the mesh of each material id in use ('none' for unassigned). */
  groups: Record<GroupedKey, Map<string, Mesh>>;
}

/** Colour and roughness for a group: the surface default, or the library material when it exists. */
function styleOf(surface: GroupedKey, key: string): { color: string; roughness: number } {
  const base = SURFACES[surface].material;
  const material = key === NO_MATERIAL ? undefined : useMaterials.getState().items[key];
  return material
    ? { color: materialColorHex(material), roughness: material.roughness }
    : { color: base.color, roughness: base.roughness };
}

export function createSurfaces(): Surfaces {
  const group = new Group();
  const fixed = {} as Record<FixedKey, Mesh>;
  for (const key of FIXED) {
    const { name, material } = SURFACES[key];
    const mesh = new Mesh(undefined, new MeshStandardMaterial(material));
    mesh.name = name;
    group.add(mesh);
    fixed[key] = mesh;
  }
  return {
    group,
    fixed,
    groups: { wall: new Map(), floor: new Map(), ceiling: new Map() },
  };
}

const disposeMesh = (mesh: Mesh): void => {
  mesh.geometry.dispose();
  (mesh.material as MeshStandardMaterial).dispose();
};

/**
 * Makes the meshes of a grouped surface match `data`: one mesh per material id with triangles.
 * Meshes of groups that disappeared are removed and disposed; the others only swap geometry.
 */
export function syncGroups(
  surfaces: Surfaces,
  surface: GroupedKey,
  data: Record<string, MeshData>,
): void {
  const map = surfaces.groups[surface];
  for (const [key, mesh] of map) {
    if (data[key] && data[key].indices.length > 0) continue;
    surfaces.group.remove(mesh);
    disposeMesh(mesh);
    map.delete(key);
  }
  for (const [key, mesh] of Object.entries(data)) {
    if (mesh.indices.length === 0) continue;
    const existing = map.get(key);
    if (existing) {
      setGeometry(existing, toGeometry(mesh));
      continue;
    }
    const base = SURFACES[surface].material;
    const created = new Mesh(
      toGeometry(mesh),
      new MeshStandardMaterial({ ...base, ...styleOf(surface, key) }),
    );
    created.name = `${SURFACES[surface].name}:${key}`;
    surfaces.group.add(created);
    map.set(key, created);
  }
}

/** Re-reads library colours and roughness into the existing materials. No geometry changes. */
export function restyleGroups(surfaces: Surfaces): void {
  for (const surface of GROUPED) {
    for (const [key, mesh] of surfaces.groups[surface]) {
      const { color, roughness } = styleOf(surface, key);
      const material = mesh.material as MeshStandardMaterial;
      material.color.set(color);
      material.roughness = roughness;
    }
  }
}

let active: Surfaces | null = null;

/** One entry per material group in the 3D view, for E2E checks. */
export function materialGroupsInfo(): {
  surface: GroupedKey;
  key: string;
  color: string;
  roughness: number;
}[] {
  if (!active) return [];
  return GROUPED.flatMap((surface) =>
    [...active!.groups[surface]].map(([key, mesh]) => {
      const material = mesh.material as MeshStandardMaterial;
      return {
        surface,
        key,
        color: `#${material.color.getHexString()}`,
        roughness: material.roughness,
      };
    }),
  );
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
    const { fixed } = surfaces;
    const tri = (m: { indices: Uint32Array }) => m.indices.length > 0;
    syncGroups(surfaces, 'wall', meshCache.mergedWalls());
    for (const kind of ['trim', 'glass'] as const) {
      const merged = meshCache.merged(kind);
      setGeometry(fixed[kind], tri(merged) ? toGeometry(merged) : null);
    }
    // floors, ceilings and bulkheads are swapped only when a new level build arrived, and the
    // door swings only when a new swing mesh did
    const level = meshCache.level;
    if (seen.current.level !== level) {
      seen.current.level = level;
      syncGroups(surfaces, 'floor', level?.floors ?? {});
      syncGroups(surfaces, 'ceiling', level?.ceilings ?? {});
      setGeometry(
        fixed.bulkhead,
        level && tri(level.bulkheads) ? toGeometry(level.bulkheads) : null,
      );
    }
    const swings = meshCache.swings;
    if (seen.current.swings !== swings) {
      seen.current.swings = swings;
      setGeometry(fixed.swing, swings && tri(swings) ? toGeometry(swings) : null);
    }
    invalidate();
  }, [version, invalidate, surfaces]);

  // library colour and roughness edits restyle the existing materials; geometry is untouched
  useEffect(() => {
    active = surfaces;
    restyleGroups(surfaces);
    const unsubscribe = useMaterials.subscribe((state, previous) => {
      if (state.items === previous.items) return;
      restyleGroups(surfaces);
      invalidate();
    });
    return () => {
      unsubscribe();
      if (active === surfaces) active = null;
    };
  }, [surfaces, invalidate]);

  useSwingVisibility(surfaces.fixed.swing, invalidate);

  useEffect(
    () => () => {
      for (const mesh of Object.values(surfaces.fixed)) disposeMesh(mesh);
      for (const surface of GROUPED) {
        for (const mesh of surfaces.groups[surface].values()) disposeMesh(mesh);
        surfaces.groups[surface].clear();
      }
    },
    [surfaces],
  );

  return <primitive object={surfaces.group} />;
}
