import type { Quality } from '../store/uiStore';

/** What one render quality level means, following the table in the technical spec. */
export interface QualitySpec {
  /** Pixel ratio: a number is used as is, a pair is clamped around the device's own ratio. */
  dpr: number | [number, number];
  /** How many lights may cast shadows, the sun or moon included. */
  casters: number;
  /** Shadow map size in pixels (a lamp's cube map uses at most `LAMP_SHADOW_MAX`). */
  shadowMap: number;
  /** `basic` is hard-edged; `pcf` filters, softer with a larger `radius`. */
  shadowType: 'basic' | 'pcf';
  /** PCF filter radius in texels. */
  radius: number;
  /** Screen-space ambient occlusion: off, the light variant, or the full one (see `AO_SETTINGS`). */
  ao: AoLevel;
  /** Screen-space reflections on glossy surfaces: off, or on with the level's `SSR_SETTINGS`. */
  reflections: ReflectionMode;
}

export type AoLevel = 'none' | 'low' | 'high';

export type ReflectionMode = 'none' | 'ssr';

/** The quality levels that draw screen-space reflections. */
export type SsrLevel = 4 | 5;

/** How one ambient occlusion variant is drawn. Lengths are in metres, at the three.js boundary. */
export interface AoSettings {
  /** Occlusion is computed at half the drawing buffer's width and height, then upsampled by depth. */
  halfRes: boolean;
  /** Hemisphere samples per pixel. */
  samples: number;
  /** Denoise taps per pixel, and the denoise radius in screen pixels. */
  denoiseSamples: number;
  denoiseRadius: number;
  /** How far occlusion reaches from a surface, in metres. */
  radius: number;
  /** Fade with depth difference, as a share of the radius; lower avoids halos behind edges. */
  distanceFalloff: number;
  /** Strength: the occlusion term is raised to this power. */
  intensity: number;
  /** The anti-aliasing pass that follows, since the canvas's own MSAA does not reach a composed frame. */
  antialias: 'fxaa' | 'smaa';
}

export const AO_SETTINGS: Record<Exclude<AoLevel, 'none'>, AoSettings> = {
  low: {
    halfRes: true,
    samples: 8,
    denoiseSamples: 4,
    denoiseRadius: 12,
    radius: 0.6,
    distanceFalloff: 1,
    intensity: 2,
    antialias: 'fxaa',
  },
  high: {
    halfRes: false,
    samples: 16,
    denoiseSamples: 8,
    denoiseRadius: 12,
    radius: 0.8,
    distanceFalloff: 1,
    intensity: 2.2,
    antialias: 'smaa',
  },
};

/**
 * How screen-space reflections are drawn at one quality level. Lengths are in metres, at the
 * three.js boundary.
 */
export interface SsrSettings {
  /** Rays are marched at half the drawing buffer's width and height, then gathered by depth. */
  halfRes: boolean;
  /** March steps per ray; the steps grow with distance, so contact reflections are the sharpest. */
  steps: number;
  /** Binary search steps that refine a hit between the last two march steps. */
  refineSteps: number;
  /** How far a ray travels from the surface, in metres. */
  maxDistance: number;
  /** How far behind a surface a ray may pass and still count as hitting it, in metres. */
  thickness: number;
  /** Surfaces this rough or rougher reflect nothing; below it strength is `(1 - r / max)^2`. */
  maxRoughness: number;
  /** Share of the screen at each edge over which reflections fade out. */
  edgeFade: number;
  /** Gather radius in reflection texels at the maximum roughness, for a blurrier reflection. */
  blurRadius: number;
}

export const SSR_SETTINGS: Record<SsrLevel, SsrSettings> = {
  4: {
    halfRes: true,
    steps: 24,
    refineSteps: 4,
    maxDistance: 5,
    thickness: 0.12,
    maxRoughness: 0.6,
    edgeFade: 0.08,
    blurRadius: 2,
  },
  5: {
    halfRes: false,
    steps: 40,
    refineSteps: 6,
    maxDistance: 7,
    thickness: 0.1,
    maxRoughness: 0.6,
    edgeFade: 0.08,
    blurRadius: 3,
  },
};

export const QUALITY_LEVELS: Record<Quality, QualitySpec> = {
  1: {
    dpr: 0.5,
    casters: 1,
    shadowMap: 512,
    shadowType: 'basic',
    radius: 1,
    ao: 'none',
    reflections: 'none',
  },
  2: {
    dpr: 0.75,
    casters: 2,
    shadowMap: 1024,
    shadowType: 'pcf',
    radius: 1,
    ao: 'none',
    reflections: 'none',
  },
  3: {
    dpr: 1,
    casters: 4,
    shadowMap: 2048,
    shadowType: 'pcf',
    radius: 3,
    ao: 'low',
    reflections: 'none',
  },
  4: {
    dpr: 1,
    casters: 8,
    shadowMap: 2048,
    shadowType: 'pcf',
    radius: 3,
    ao: 'high',
    reflections: 'ssr',
  },
  5: {
    dpr: [1, 2],
    casters: Infinity,
    shadowMap: 4096,
    shadowType: 'pcf',
    radius: 3,
    ao: 'high',
    reflections: 'ssr',
  },
};

/** The reflection settings a quality level draws with, or null when it has none. */
export function ssrLevelOf(quality: Quality): SsrLevel | null {
  return QUALITY_LEVELS[quality].reflections === 'ssr' ? (quality as SsrLevel) : null;
}

/** A point lamp renders six faces per shadow, so its map is capped below the sun's. */
export const LAMP_SHADOW_MAX = 1024;
