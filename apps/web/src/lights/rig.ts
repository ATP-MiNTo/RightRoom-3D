import {
  MOON_TINT,
  kelvinToLinearRgb,
  moonStrength,
  skyDaylight,
  skyVector,
  sunKelvin,
  sunMoonDirection,
  sunStrength,
  tintRgb,
  type Rgb,
} from '@rp/geometry';
import { PRESET_KELVIN, type Project } from '@rp/schema';

type Mood = Project['environment']['mood'];

/**
 * The hemisphere light's intensity while the environment light is off: a fixed, readable
 * baseline that does not follow mood or time. With the environment light on there is no ambient.
 */
export const HEMI_BASE = 1.1;
/** Directional intensity of the sun at full strength, and of the full moon high in the sky. */
export const SUN_PEAK = 3.2;
export const MOON_PEAK = 0.4;
/** The share of the sun an Evening mood keeps: dim, so the lamps dominate. */
export const EVENING_SUN = 0.35;
/**
 * The share of the sky's daylight each mood keeps. Night is the PRD's "Dim / Night"; the stored
 * name stays `night`. Evening matches the sun's dimming.
 */
export const MOOD_SKY: Record<Mood, number> = { day: 1, evening: EVENING_SUN, night: 0 };
/** The sky level the full moon gives, against 1 for a clear day. */
export const MOON_SKY = 0.06;
/**
 * Intensity of the light of one reference window (1.2 m by 1.2 m) at sky level 1, in scene units
 * (candela, like a lamp). It falls off with 1 / distance, so a floor 2.5 m from a window gets
 * about 1.6 at noon, a little under the Day baseline ambient. A calibration by eye.
 */
export const SKY_PEAK = 4;
export const SKY_REF_AREA = 1.44;
/** A window's light scales with its glass area, within these multiples of the reference. */
const SKY_AREA_MIN = 0.5;
const SKY_AREA_MAX = 3;
/** Colour temperature of daylight from the open sky. */
export const SKY_KELVIN = 7500;

export interface DirectionalRig {
  /** False when the light contributes nothing and should not be in the scene. */
  active: boolean;
  /** Unit vector from the scene towards the body, in world axes. */
  dir: { x: number; y: number; z: number };
  colour: Rgb;
  intensity: number;
}

/** The light the open sky gives through a window. */
export interface SkyLevel {
  /** 0 (none) to 1 (clear day). */
  level: number;
  colour: Rgb;
}

const NO_SKY: SkyLevel = { level: 0, colour: { r: 1, g: 1, b: 1 } };

export interface SkyRig {
  /** Hemisphere light intensity: the fixed baseline when the environment light is off, else 0. */
  ambient: number;
  /** Sky light for exterior windows; level 0 when the environment light is off. */
  sky: SkyLevel;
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
 * The sky's level and colour from the mood, the sun's elevation (null when unknown) and the
 * moon's strength share (0 to 1). Daylight follows the sun's height, lingering through twilight,
 * scaled by the mood (none at Night); the moon adds a faint, blue light on top of it. The colour
 * is the mean of the daylight and moonlight colours, weighted by what each contributes.
 */
export function skyLevel(mood: Mood, sunElevation: number | null, moonShare: number): SkyLevel {
  const day = sunElevation === null ? 0 : skyDaylight(sunElevation) * MOOD_SKY[mood];
  const moon = MOON_SKY * moonShare;
  const level = Math.min(1, day + moon);
  if (level <= 0) return NO_SKY;
  const a = kelvinToLinearRgb(SKY_KELVIN);
  const b = tintRgb(kelvinToLinearRgb(PRESET_KELVIN.moon), MOON_TINT);
  const w = day / (day + moon);
  return {
    level,
    colour: { r: a.r * w + b.r * (1 - w), g: a.g * w + b.g * (1 - w), b: a.b * w + b.b * (1 - w) },
  };
}

/**
 * Intensity of the sky light of one window of `widthMm` by `heightMm` at a sky level. The glass's
 * `opacity` (percent, 0 clear to 100 solid) takes its share of the light away.
 */
export function skyOpeningIntensity(
  level: number,
  widthMm: number,
  heightMm: number,
  opacity = 0,
): number {
  const area = (widthMm * heightMm) / 1e6 / SKY_REF_AREA;
  const clear = 1 - Math.min(100, Math.max(0, opacity)) / 100;
  return SKY_PEAK * level * Math.min(SKY_AREA_MAX, Math.max(SKY_AREA_MIN, area)) * clear;
}

/**
 * What the sky contributes at an instant.
 *
 * With the environment light off there is no simulation: no sun, moon or sky light, only the
 * fixed baseline ambient, so the scene is always readable.
 *
 * With it on there is no ambient. The sun (warmer and weaker low in the sky, off below the
 * horizon, off in Night, dim in Evening) and the moon light the room through the real openings,
 * and `sky` is the level of the light the open sky sends through exterior windows. The moon
 * lights the room only when the sun does not: above the horizon, not new, and sun inactive.
 */
export function skyRig(
  site: Project['site'],
  mood: Mood,
  dateTime: string,
  envLight: boolean,
): SkyRig {
  if (!envLight) {
    return {
      ambient: HEMI_BASE,
      sky: NO_SKY,
      sun: OFF,
      moon: OFF,
      sunElevation: null,
      moonFraction: 0,
    };
  }
  const pos = sunMoonDirection({ ...site, dateTime });
  if (!pos) {
    return { ambient: 0, sky: NO_SKY, sun: OFF, moon: OFF, sunElevation: null, moonFraction: 0 };
  }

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
  return {
    ambient: 0,
    sky: skyLevel(mood, pos.sun.elevation, moonShare),
    sun,
    moon,
    sunElevation: pos.sun.elevation,
    moonFraction: pos.moon.fraction,
  };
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

/** An orthographic shadow camera that tightly encloses the bounds, as seen along a direction. */
export interface ShadowFit {
  /** Where the light stands and what it looks at (the middle of the bounds), metres. */
  position: [number, number, number];
  target: [number, number, number];
  /** The frustum's sides in the light's own view, relative to the target, and its depth range, metres. */
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
}

/** Slack around the fitted frustum, metres: room for the filter taps at its edge. */
const FIT_PAD = 0.1;

/**
 * Fits a directional shadow camera to the bounds: the frustum is the box's extent in the light's
 * own view (its eight corners projected on the light's axes), not a sphere around it, so a shadow
 * map texel covers as little floor as it can. The axes are the ones three.js builds for a light
 * looking at its target with `up` (0, 1, 0).
 */
export function shadowFit(b: Bounds, dir: { x: number; y: number; z: number }): ShadowFit {
  const cx = (b.minX + b.maxX) / 2000;
  const cz = (b.minZ + b.maxZ) / 2000;
  const cy = b.top / 2000;
  // z points from the target to the light; x = up cross z, y = z cross x (x is (1, 0, 0) straight above)
  const zx = dir.x;
  const zy = dir.y;
  const zz = dir.z;
  let xx = zz;
  let xz = -zx;
  const xl = Math.hypot(xx, xz);
  if (xl < 1e-9) {
    xx = 1;
    xz = 0;
  } else {
    xx /= xl;
    xz /= xl;
  }
  const yx = zy * xz;
  const yy = zz * xx - zx * xz;
  const yz = -zy * xx;
  let left = Infinity;
  let right = -Infinity;
  let bottom = Infinity;
  let top = -Infinity;
  let nearest = Infinity;
  let farthest = -Infinity;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        const dx = (sx * (b.maxX - b.minX)) / 2000;
        const dy = (sy * b.top) / 2000;
        const dz = (sz * (b.maxZ - b.minZ)) / 2000;
        const u = dx * xx + dz * xz;
        const v = dx * yx + dy * yy + dz * yz;
        const w = dx * zx + dy * zy + dz * zz;
        left = Math.min(left, u);
        right = Math.max(right, u);
        bottom = Math.min(bottom, v);
        top = Math.max(top, v);
        nearest = Math.min(nearest, w);
        farthest = Math.max(farthest, w);
      }
  // the light stands just beyond the box's nearest-to-the-light corner
  const dist = farthest + FIT_PAD;
  return {
    position: [cx + dir.x * dist, cy + dir.y * dist, cz + dir.z * dist],
    target: [cx, cy, cz],
    left: left - FIT_PAD,
    right: right + FIT_PAD,
    top: top + FIT_PAD,
    bottom: bottom - FIT_PAD,
    near: FIT_PAD / 2,
    far: dist - nearest + FIT_PAD,
  };
}

/** The hour on the site's own clock each mood sets the time to. */
export const MOOD_HOURS = { day: 8, evening: 18, night: 22 } as const;

/** Minutes since midnight on the site's clock for a mood's preset time. */
export const moodMinutes = (mood: keyof typeof MOOD_HOURS): number => MOOD_HOURS[mood] * 60;
