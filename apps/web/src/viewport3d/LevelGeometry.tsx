import { useEffect, useRef, useState } from 'react';
import { NO_MATERIAL, type MeshData } from '@rp/geometry';
import { glassLightBlock } from '@rp/schema';
import { materialColorHex, useMaterials } from '../store/materialStore';
import { useUiStore } from '../store/uiStore';
import {
  BackSide,
  DoubleSide,
  Group,
  Mesh,
  MeshDepthMaterial,
  MeshDistanceMaterial,
  MeshStandardMaterial,
  ShaderChunk,
  type BufferGeometry,
} from 'three';
import { useSceneVersion } from './geometryClient';
import { meshCache, toGeometry } from './meshCache';
import { textureCache } from './textureCache';
import { useSceneInvalidate } from './ShadowCache';

export const SURFACES = {
  wall: { name: 'walls', material: { color: '#e8e2d6', roughness: 0.9 } },
  trim: { name: 'trim', material: { color: '#f8f6f0', roughness: 0.6 } },
  // Door knobs and handles: a brass tone, kept dull so no light makes it glow.
  hardware: {
    name: 'hardware',
    material: { color: '#d4af5a', metalness: 0.2, roughness: 0.45 },
  },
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
      // The shadow pass draws only the pane's far faces, as for every other closed solid. Drawn
      // double-sided, the face towards the light would store its own depth and shadow itself.
      shadowSide: BackSide,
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

/**
 * Surfaces drawn as one mesh per group: wall faces, floors and ceiling sections by material id,
 * window panes by opacity bucket.
 */
const GROUPED = ['wall', 'floor', 'ceiling', 'glass'] as const;
type GroupedKey = (typeof GROUPED)[number];
/** The grouped surfaces styled from the materials library (panes are styled by opacity). */
const LIBRARY = ['wall', 'floor', 'ceiling'] as const;
type LibraryKey = (typeof LIBRARY)[number];
/** Surfaces drawn as a single mesh each. */
const FIXED = ['trim', 'hardware', 'bulkhead', 'swing'] as const;
type FixedKey = (typeof FIXED)[number];
type SurfaceKey = GroupedKey | FixedKey;

/** Glass casts per group instead (see `glassShadowMaterials`), so it is not listed here. */
const NO_CAST: ReadonlySet<SurfaceKey> = new Set(['floor', 'swing']);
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
 * Sets a pane group's material for an opacity bucket (percent): the clear glass look at 0, a
 * solid pane at 100. A solid pane writes depth, as nothing shows through it. The pane receives
 * shadows either way, so a pane the ceiling or walls shade does not light up; it casts them
 * in proportion to its opacity, see `glassShadowMaterials`.
 */
function styleGlass(target: MeshStandardMaterial, bucket: number): void {
  const clear = SURFACES.glass.material.opacity;
  target.opacity = clear + (1 - clear) * (bucket / 100);
  target.depthWrite = bucket >= 100;
}

/**
 * How far a pane looks up its shadows off its own surface, along its normal, in metres. A pane is
 * a 6 mm box: with only the lights' 1 mm normal bias, its lit face sat almost on its own depth in
 * the shadow map, so the filter (wide for the sun's soft edge) found the pane in front of itself
 * on slanted light and the pane shadowed itself in bands, dark at any opacity. 100 mm is more than
 * the widest shadow filter reaches, so the lookup point is clear of the pane's own depth, while
 * walls and ceilings still shade a pane on an interior wall.
 */
export const GLASS_SHADOW_NORMAL_BIAS = 0.1;

/** The shadow lookup of a pane, moved off the pane by `GLASS_SHADOW_NORMAL_BIAS`. */
const GLASS_SHADOW_VERTEX = ShaderChunk.shadowmap_vertex.replaceAll(
  '.shadowNormalBias',
  `.shadowNormalBias + ${GLASS_SHADOW_NORMAL_BIAS.toFixed(3)}`,
);

/** Makes a pane material look up its shadows clear of its own surface. */
function glassReceiver(material: MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <shadowmap_vertex>',
      GLASS_SHADOW_VERTEX,
    );
  };
  material.customProgramCacheKey = () => 'glassReceiver';
}

/**
 * Makes a group's three.js material match its library material: colour and roughness for a colour
 * fill; for a photo material, the albedo and normal textures once they are loaded (white base
 * colour, so the photo shows true), or the flat fallback colour until then.
 */
function styleMaterial(target: MeshStandardMaterial, surface: LibraryKey, key: string): void {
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
    // The door swing overlay is not a surface; floors only receive, as nothing lies under them.
    mesh.castShadow = !NO_CAST.has(key);
    mesh.receiveShadow = !NO_RECEIVE.has(key);
    group.add(mesh);
    fixed[key] = mesh;
  }
  return {
    group,
    fixed,
    groups: { wall: new Map(), floor: new Map(), ceiling: new Map(), glass: new Map() },
  };
}

/** Side of the Bayer matrix the glass shadow dither uses (8 gives 64 evenly spread levels). */
const DITHER_SIDE = 8;

/** GLSL for an ordered Bayer threshold in (0, 1) from a texel position, built recursively. */
const BAYER_GLSL = /* glsl */ `
uniform float glassOpacity;
float bayerThreshold( vec2 p ) {
  ivec2 q = ivec2( mod( p, ${DITHER_SIDE}.0 ) );
  int v = 0;
  for ( int i = 0; i < ${Math.log2(DITHER_SIDE)}; i ++ ) {
    int bx = ( q.x >> i ) & 1;
    int by = ( ( q.x ^ q.y ) >> i ) & 1;
    v = ( v << 2 ) | ( by << 1 ) | bx;
  }
  return ( float( v ) + 0.5 ) / ${DITHER_SIDE * DITHER_SIDE}.0;
}
`;

/**
 * Makes a shadow pass material drop the texels an ordered dither leaves clear, so a pane keeps a
 * share of its shadow equal to its opacity. The opacity is a uniform, so each material type
 * compiles once whatever the bucket.
 */
function ditherShadow(material: MeshDepthMaterial | MeshDistanceMaterial, opacity: number): void {
  material.userData.glassOpacity = opacity;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.glassOpacity = { value: opacity };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${BAYER_GLSL}\nvoid main() {`)
      .replace(
        'vec4 diffuseColor = vec4( 1.0 );',
        'vec4 diffuseColor = vec4( 1.0 );\n\tif ( glassOpacity <= bayerThreshold( gl_FragCoord.xy ) ) discard;',
      );
  };
  material.customProgramCacheKey = () => `glassDither${material.type}`;
}

/**
 * The shadow pass materials of a pane group of this opacity bucket. A shadow map is binary, so
 * the pane is dithered with an ordered Bayer pattern in shadow-map texel space: the share of
 * texels it blocks equals the opacity, and the shadow filter turns that into a proportional
 * dimming (a regular pattern filters far more evenly than random noise). Directional and spot
 * lights use the depth material, point lights the distance one. Created once per mesh; a group's
 * bucket never changes.
 */
function glassShadowMaterials(bucket: number): {
  depth: MeshDepthMaterial;
  distance: MeshDistanceMaterial;
} {
  const opacity = glassLightBlock(bucket);
  const depth = new MeshDepthMaterial();
  const distance = new MeshDistanceMaterial();
  ditherShadow(depth, opacity);
  ditherShadow(distance, opacity);
  return { depth, distance };
}

const disposeMesh = (mesh: Mesh): void => {
  mesh.geometry.dispose();
  (mesh.material as MeshStandardMaterial).dispose();
  mesh.customDepthMaterial?.dispose();
  mesh.customDistanceMaterial?.dispose();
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
    if (surface === 'glass') {
      styleGlass(material, Number(key));
      glassReceiver(material);
    } else styleMaterial(material, surface, key);
    const created = new Mesh(toGeometry(mesh), material);
    created.name = `${SURFACES[surface].name}:${key}`;
    if (surface === 'glass') {
      // bucket 0 is clear glass and casts nothing; any other bucket casts a dithered shadow
      const bucket = Number(key);
      created.castShadow = bucket > 0;
      if (bucket > 0) {
        const shadow = glassShadowMaterials(bucket);
        created.customDepthMaterial = shadow.depth;
        created.customDistanceMaterial = shadow.distance;
      }
    } else created.castShadow = !NO_CAST.has(surface);
    created.receiveShadow = !NO_RECEIVE.has(surface);
    surfaces.group.add(created);
    map.set(key, created);
  }
}

/** Re-reads library colours, roughness and textures into the existing materials. No geometry changes. */
export function restyleGroups(surfaces: Surfaces): void {
  for (const surface of LIBRARY) {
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
  surface: LibraryKey;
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
  return LIBRARY.flatMap((surface) =>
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

/** One entry per window pane group in the 3D view, for E2E checks. */
export function glassGroupsInfo(): {
  bucket: number;
  opacity: number;
  depthWrite: boolean;
  castShadow: boolean;
  /** The share of light the pane's shadow pass keeps blocking (its dither opacity), 0 without one. */
  shadowOpacity: number;
  receiveShadow: boolean;
}[] {
  if (!active) return [];
  return [...active.groups.glass]
    .map(([key, mesh]) => {
      const material = mesh.material as MeshStandardMaterial;
      return {
        bucket: Number(key),
        opacity: material.opacity,
        depthWrite: material.depthWrite,
        castShadow: mesh.castShadow,
        shadowOpacity: (mesh.customDepthMaterial?.userData.glassOpacity as number | undefined) ?? 0,
        receiveShadow: mesh.receiveShadow,
      };
    })
    .sort((a, b) => a.bucket - b.bucket);
}

/** Swaps new geometry into a mesh and frees the old buffers. */
function setGeometry(mesh: Mesh, next: BufferGeometry | null): void {
  const old = mesh.geometry;
  mesh.geometry = next ?? new (old.constructor as new () => BufferGeometry)();
  old.dispose();
}

/**
 * Walls, trim, hardware, glass, floors, ceilings and bulkheads. Chunks come from the worker; this
 * component only swaps buffers and asks for a frame.
 */
export function LevelGeometry() {
  const invalidate = useSceneInvalidate();
  const version = useSceneVersion((s) => s.version);
  const [surfaces] = useState(createSurfaces);
  const seen = useRef<{ level: unknown; swings: unknown }>({ level: null, swings: null });

  useEffect(() => {
    const { fixed } = surfaces;
    const tri = (m: { indices: Uint32Array }) => m.indices.length > 0;
    syncGroups(surfaces, 'wall', meshCache.mergedWalls());
    syncGroups(surfaces, 'glass', meshCache.mergedGlass());
    for (const kind of ['trim', 'hardware'] as const) {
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
