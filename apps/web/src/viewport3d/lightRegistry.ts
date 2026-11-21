import type { RootState } from '@react-three/fiber';
import type { DirectionalLight, HemisphereLight, Light, Object3D } from 'three';
import type { Id } from '@rp/schema';

/**
 * The lights the scene really holds, so tests can read what is rendered rather than what the
 * store says. Kept in its own module so reading it does not pull the 3D code into the start-up
 * chunk.
 */
export const skyLights: {
  hemi: HemisphereLight | null;
  sun: DirectionalLight | null;
  moon: DirectionalLight | null;
} = { hemi: null, sun: null, moon: null };

/** Live three.js lights by lamp id. */
export const lampLights = new Map<Id, Light>();

/** The live r3f state (renderer, scene, camera), so the end-to-end hook can render a probe view. */
export const sceneProbe: { get: (() => RootState) | null } = {
  get: null,
};

/** The rendered group of each lamp (fixture and light), so the 3D view can pick and measure them. */
export const lampGroups = new Map<Id, Object3D>();

/**
 * The ambient occlusion the 3D view is drawing: `none` until a composer has rendered a frame with
 * it, then its variant and the anti-aliasing pass after it, and whether that frame had
 * screen-space reflections (and at half resolution). Read by the test hook.
 */
export const aoState: {
  level: 'none' | 'low' | 'high';
  antialias: 'fxaa' | 'smaa' | null;
  reflections: 'none' | 'ssr';
  reflectionsHalfRes: boolean | null;
} = {
  level: 'none',
  antialias: null,
  reflections: 'none',
  reflectionsHalfRes: null,
};
