import {
  MOON_TINT,
  kelvinToLinearRgb,
  moonStrength,
  skyVector,
  sunKelvin,
  sunMoonDirection,
  sunStrength,
  tintRgb,
  type Rgb,
} from '@rp/geometry';
import { PRESET_KELVIN, type Project } from '@rp/schema';

type Mood = Project['environment']['mood'];

/** The hemisphere light's intensity at mood Day. */
export const HEMI_BASE = 1.1;
/**
 * How much of the ambient light each mood keeps. Night is the PRD's "Dim / Night"; the stored
 * name stays `night`.
 */
export const MOOD_AMBIENT: Record<Mood, number> = { day: 1, evening: 0.25, night: 0.02 };
/** Directional intensity of the sun at full strength, and of the full moon high in the sky. */
export const SUN_PEAK = 3.2;
export const MOON_PEAK = 0.4;
/** The share of the sun an Evening mood keeps: dim, so the lamps dominate. */
export const EVENING_SUN = 0.35;

export interface DirectionalRig {
  /** False when the light contributes nothing and should not be in the scene. */
  active: boolean;
  /** Unit vector from the scene towards the body, in world axes. */
  dir: { x: number; y: number; z: number };
  colour: Rgb;
  intensity: number;
}

export interface SkyRig {
  /** Hemisphere light intensity. */
  ambient: number;
  sun: DirectionalRig;
  moon: DirectionalRig;
  /** The sun's elevation in degrees, or null when the date is unreadable. */
  sunElevation: number | null;
  moonFraction: number;
}

const OFF: DirectionalRig = {
  active: false,
  dir: { x: 0, y: 1, z: 0 },
  colour: { r: 1, g: 1, b: 1 },
  intensity: 0,
};

/**
 * What the sky contributes at an instant: the ambient level for the mood, a sun (warmer and
 * weaker low in the sky, off below the horizon, off in Night, dim in Evening) and a moon. The
 * moon lights the room only when the sun does not: above the horizon, not new, and sun inactive.
 */
export function skyRig(site: Project['site'], mood: Mood, dateTime: string): SkyRig {
  const ambient = HEMI_BASE * MOOD_AMBIENT[mood];
  const pos = sunMoonDirection({ ...site, dateTime });
  if (!pos) return { ambient, sun: OFF, moon: OFF, sunElevation: null, moonFraction: 0 };

  const sunShare =
    mood === 'night' ? 0 : sunStrength(pos.sun.elevation) * (mood === 'evening' ? EVENING_SUN : 1);
  const sunActive = sunShare > 0;
  const sun: DirectionalRig = sunActive
    ? {
        active: true,
        dir: skyVector(pos.sun),
        colour: kelvinToLinearRgb(sunKelvin(pos.sun.elevation)),
        intensity: SUN_PEAK * sunShare,
      }
    : OFF;

  const moonShare = sunActive ? 0 : moonStrength(pos.moon.elevation, pos.moon.fraction);
  const moon: DirectionalRig =
    moonShare > 0
      ? {
          active: true,
          dir: skyVector(pos.moon),
          colour: tintRgb(kelvinToLinearRgb(PRESET_KELVIN.moon), MOON_TINT),
          intensity: MOON_PEAK * moonShare,
        }
      : OFF;
  return { ambient, sun, moon, sunElevation: pos.sun.elevation, moonFraction: pos.moon.fraction };
}

/** Plan extent of the project in mm and the top of its ceilings. */
export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  top: number;
}

/** Margin around the walls so objects just outside them still fall inside the shadow frustum, mm. */
const BOUNDS_MARGIN = 1500;
const FALLBACK: Bounds = { minX: 0, maxX: 6000, minZ: 0, maxZ: 6000, top: 2700 };

/** The box the shadow cameras must cover: every wall node and ceiling, plus a margin. */
export function projectBounds(p: Pick<Project, 'nodes' | 'ceilings'>): Bounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const n of Object.values(p.nodes)) {
    minX = Math.min(minX, n.pos.x);
    maxX = Math.max(maxX, n.pos.x);
    minZ = Math.min(minZ, n.pos.y);
    maxZ = Math.max(maxZ, n.pos.y);
  }
  if (minX === Infinity) return FALLBACK;
  let top = 2700;
  for (const c of Object.values(p.ceilings)) {
    if (c.shape.kind === 'flat') top = Math.max(top, c.shape.height);
    else for (const q of c.shape.points) top = Math.max(top, q.y);
  }
  return {
    minX: minX - BOUNDS_MARGIN,
    maxX: maxX + BOUNDS_MARGIN,
    minZ: minZ - BOUNDS_MARGIN,
    maxZ: maxZ + BOUNDS_MARGIN,
    top: top + 500,
  };
}

/** An orthographic shadow camera that exactly encloses the bounds, as seen along a direction. */
export interface ShadowFit {
  /** Where the light stands and what it looks at, metres. */
  position: [number, number, number];
  target: [number, number, number];
  /** Half the side of the square frustum, and its depth range, metres. */
  half: number;
  near: number;
  far: number;
}

/** Fits a directional shadow camera to the bounds: a sphere around the box, so any direction fits. */
export function shadowFit(b: Bounds, dir: { x: number; y: number; z: number }): ShadowFit {
  const cx = (b.minX + b.maxX) / 2000;
  const cz = (b.minZ + b.maxZ) / 2000;
  const cy = b.top / 2000;
  const hx = (b.maxX - b.minX) / 2000;
  const hz = (b.maxZ - b.minZ) / 2000;
  const hy = b.top / 2000;
  const radius = Math.hypot(hx, hy, hz);
  return {
    position: [cx + dir.x * radius * 2, cy + dir.y * radius * 2, cz + dir.z * radius * 2],
    target: [cx, cy, cz],
    half: radius,
    near: radius * 0.5,
    far: radius * 3.5,
  };
}
