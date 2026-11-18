import { BoxGeometry, CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three';
import type { LightKind } from '@rp/schema';

/** One piece of a lamp's visible fixture, in metres, in the lamp's local space (y up, front +z). */
export interface FixturePart {
  geo: 'box' | 'cylinder' | 'sphere';
  /** box: [w, h, d]; cylinder: [radius, height]; sphere: [radius]. */
  size: number[];
  pos: [number, number, number];
  /** The glowing part: it takes the lamp's colour as an emissive while the lamp is on. */
  glow?: boolean;
}

/**
 * Small fixtures drawn at each lamp's anchor: ceiling and spot sit just under the ceiling, a
 * pendant hangs on a cord, a wall lamp stands out of its wall, floor and table lamps stand on
 * their base, and a strip is a thin bar. Heights match `CEILING_DROP` and `LIGHT_LIFT`.
 */
export const FIXTURES: Record<LightKind, FixturePart[]> = {
  ceiling: [
    { geo: 'cylinder', size: [0.15, 0.04], pos: [0, 0.03, 0] },
    { geo: 'cylinder', size: [0.12, 0.02], pos: [0, 0, 0], glow: true },
  ],
  pendant: [
    { geo: 'cylinder', size: [0.008, 0.52], pos: [0, 0.34, 0] },
    { geo: 'sphere', size: [0.13], pos: [0, 0, 0], glow: true },
  ],
  wall: [
    { geo: 'box', size: [0.16, 0.2, 0.05], pos: [0, 0, -0.035] },
    { geo: 'sphere', size: [0.05], pos: [0, 0, 0.01], glow: true },
  ],
  floor: [
    { geo: 'cylinder', size: [0.15, 0.025], pos: [0, 0.0125, 0] },
    { geo: 'cylinder', size: [0.012, 1.35], pos: [0, 0.7, 0] },
    { geo: 'cylinder', size: [0.17, 0.26], pos: [0, 1.4, 0], glow: true },
  ],
  table: [
    { geo: 'cylinder', size: [0.08, 0.02], pos: [0, 0.01, 0] },
    { geo: 'cylinder', size: [0.015, 0.22], pos: [0, 0.13, 0] },
    { geo: 'cylinder', size: [0.1, 0.18], pos: [0, 0.32, 0], glow: true },
  ],
  spot: [
    { geo: 'cylinder', size: [0.05, 0.08], pos: [0, 0.03, 0] },
    { geo: 'cylinder', size: [0.04, 0.01], pos: [0, -0.01, 0], glow: true },
  ],
  strip: [{ geo: 'box', size: [1, 0.02, 0.04], pos: [0, 0, 0], glow: true }],
};

const cache = new Map<string, BufferGeometry>();

/** Shared geometry for a fixture part. Cached for the life of the page: there are a handful. */
export function fixtureGeometry(part: FixturePart): BufferGeometry {
  const key = `${part.geo}:${part.size.join(',')}`;
  let g = cache.get(key);
  if (!g) {
    const s = part.size;
    g =
      part.geo === 'box'
        ? new BoxGeometry(s[0], s[1], s[2])
        : part.geo === 'cylinder'
          ? new CylinderGeometry(s[0], s[0], s[1], 20)
          : new SphereGeometry(s[0], 16, 12);
    cache.set(key, g);
  }
  return g;
}
