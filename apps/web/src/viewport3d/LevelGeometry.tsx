import { useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { NO_MATERIAL, type MeshData } from '@rp/geometry';
import { materialColorHex, useMaterials } from '../store/materialStore';
import { useUiStore } from '../store/uiStore';
import { DoubleSide, Group, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three';
import { useSceneVersion } from './geometryClient';
import { meshCache, toGeometry } from './meshCache';
import { textureCache } from './textureCache';

export const SURFACES = {
  wall: { name: 'walls', material: { color: '#e8e2d6', roughness: 0.9 } },
  trim: { name: 'trim', material: { color: '#f8f6f0', roughness: 0.6 } },
  glass: {
    name: 'glass',
    material: {
      // Dull and dark enough not to glow: glass is not metal, and a low roughness would turn the
      // sun and lamps into a bright specular patch on the pane.
      color: '#7fa3bd',
      metalness: 0,
      roughness: 0.35,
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
type SurfaceKey = GroupedKey | FixedKey;

const NO_CAST: ReadonlySet<SurfaceKey> = new Set(['glass', 'floor', 'swing']);
const NO_RECEIVE: ReadonlySet<SurfaceKey> = new Set(['swing']);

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

/**
 * Makes a group's three.js material match its library material: colour and roughness for a colour
 * fill; for a photo material, the albedo and normal textures once they are loaded (white base
 * colour, so the photo shows true), or the flat fallback colour until then.
 */
function styleMaterial(target: MeshStandardMaterial, surface: GroupedKey, key: string): void {
  const base = SURFACES[surface].material;
  const material = key === NO_MATERIAL ? undefined : useMaterials.getState().items[key];
  const textures = textureCache.get(material);
  if (!material) {
    target.color.set(base.color);
    target.roughness = base.roughness;
  } else {
    target.color.set(textures ? '#ffffff' : materialColorHex(material));
    target.roughness = material.roughness;
  }
  const map = textures?.map ?? null;
  const normalMap = textures?.normalMap ?? null;
  if (target.map !== map || target.normalMap !== normalMap) {
    // a map appearing or going away changes the shader, so the program is rebuilt
    target.map = map;
    target.normalMap = normalMap;
    target.needsUpdate = true;
  }
}

export function createSurfaces(): Surfaces {
  const group = new Group();
  const fixed = {} as Record<FixedKey, Mesh>;
  for (const key of FIXED) {
    const { name, material } = SURFACES[key];
    const mesh = new Mesh(undefined, new MeshStandardMaterial(material));
    mesh.name = name;
    // Glass casts nothing, so light still passes through the hole, but it receives shadows, so a
    // pane the ceiling or walls shade does not light up; the door swing overlay is not a surface;
    // floors only receive, as nothing lies under them.
    mesh.castShadow = !NO_CAST.has(key);
    mesh.receiveShadow = !NO_RECEIVE.has(key);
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
    const material = new MeshStandardMaterial({ ...SURFACES[surface].material });
    styleMaterial(material, surface, key);
    const created = new Mesh(toGeometry(mesh), material);
    created.name = `${SURFACES[surface].name}:${key}`;
    created.castShadow = !NO_CAST.has(surface);
    created.receiveShadow = !NO_RECEIVE.has(surface);
    surfaces.group.add(created);
    map.set(key, created);
  }
}

/** Re-reads library colours, roughness and textures into the existing materials. No geometry changes. */
export function restyleGroups(surfaces: Surfaces): void {
  for (const surface of GROUPED) {
    for (const [key, mesh] of surfaces.groups[surface]) {
      styleMaterial(mesh.material as MeshStandardMaterial, surface, key);
    }
  }
}

let active: Surfaces | null = null;

/** Largest minus smallest u and v of a geometry, in UV units (metres). */
function uvSpanOf(geometry: BufferGeometry): { u: number; v: number } {
  const uv = geometry.getAttribute('uv');
  if (!uv || uv.count === 0) return { u: 0, v: 0 };
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i));
    u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i));
    v1 = Math.max(v1, uv.getY(i));
  }
  return { u: u1 - u0, v: v1 - v0 };
}

/** One entry per material group in the 3D view, for E2E checks. */
export function materialGroupsInfo(): {
  surface: GroupedKey;
  key: string;
  color: string;
  roughness: number;
  /** Whether an albedo texture is applied. */
  map: boolean;
  normalMap: boolean;
  /** The albedo texture's repeat (tiles per metre of UV), or null without a texture. */
  repeat: { x: number; y: number } | null;
  /** How far the group's UVs run in metres (largest minus smallest), for counting tiles. */
  uvSpan: { u: number; v: number };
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
        map: material.map !== null,
        normalMap: material.normalMap !== null,
        repeat: material.map ? { x: material.map.repeat.x, y: material.map.repeat.y } : null,
        uvSpan: uvSpanOf(mesh.geometry),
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
    // textures arrive (or are disposed) after the material itself
    const unsubscribeTextures = textureCache.subscribe(() => {
      restyleGroups(surfaces);
      invalidate();
    });
    return () => {
      unsubscribe();
      unsubscribeTextures();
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
