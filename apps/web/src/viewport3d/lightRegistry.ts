import type { DirectionalLight, HemisphereLight, Light } from 'three';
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
