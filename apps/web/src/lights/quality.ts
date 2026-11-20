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
}

export type AoLevel = 'none' | 'low' | 'high';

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

export const QUALITY_LEVELS: Record<Quality, QualitySpec> = {
  1: { dpr: 0.5, casters: 1, shadowMap: 512, shadowType: 'basic', radius: 1, ao: 'none' },
  2: { dpr: 0.75, casters: 2, shadowMap: 1024, shadowType: 'pcf', radius: 1, ao: 'none' },
  3: { dpr: 1, casters: 4, shadowMap: 2048, shadowType: 'pcf', radius: 3, ao: 'low' },
  4: { dpr: 1, casters: 8, shadowMap: 2048, shadowType: 'pcf', radius: 3, ao: 'high' },
  5: { dpr: [1, 2], casters: Infinity, shadowMap: 4096, shadowType: 'pcf', radius: 3, ao: 'high' },
};

/** A point lamp renders six faces per shadow, so its map is capped below the sun's. */
export const LAMP_SHADOW_MAX = 1024;
