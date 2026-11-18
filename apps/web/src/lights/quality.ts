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
}

export const QUALITY_LEVELS: Record<Quality, QualitySpec> = {
  1: { dpr: 0.5, casters: 1, shadowMap: 512, shadowType: 'basic', radius: 1 },
  2: { dpr: 0.75, casters: 2, shadowMap: 1024, shadowType: 'pcf', radius: 1 },
  3: { dpr: 1, casters: 4, shadowMap: 2048, shadowType: 'pcf', radius: 3 },
  4: { dpr: 1, casters: 8, shadowMap: 2048, shadowType: 'pcf', radius: 3 },
  5: { dpr: [1, 2], casters: Infinity, shadowMap: 4096, shadowType: 'pcf', radius: 3 },
};

/** A point lamp renders six faces per shadow, so its map is capped below the sun's. */
export const LAMP_SHADOW_MAX = 1024;
