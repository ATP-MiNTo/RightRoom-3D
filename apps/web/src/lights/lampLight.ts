import { MOON_TINT, kelvinToLinearRgb, tintRgb, type Rgb } from '@rp/geometry';
import { MIN_BEAM_ANGLE, lightBeamAngle, type LightKind, type LightSource } from '@rp/schema';

/**
 * Luminous flux of each kind at brightness 1, in lumens. Typical retail lamps: a 1600 lm ceiling
 * fitting, a 1000 lm floor lamp, a 450 lm table lamp, and narrow, bright spots.
 */
export const LAMP_LUMENS: Record<LightKind, number> = {
  ceiling: 1600,
  pendant: 500,
  wall: 600,
  floor: 1000,
  table: 450,
  spot: 250,
  strip: 800,
};

/**
 * Scene units per candela. The scene's ambient light and materials are not photometric, so this
 * is a calibration, not a physical constant: it makes a 1600 lm ceiling lamp light the floor
 * below it about as strongly as the Day ambient does. Intensity grows linearly with brightness.
 */
export const CANDELA_SCALE = 0.057;

/**
 * An LED strip is a RectAreaLight, which takes a luminance rather than a candela. This is its
 * value at brightness 1, scene units; a 1 m by 4 cm strip then washes a wall a hand's width away.
 */
export const STRIP_LUMINANCE = 50;

/** A cone's lumens are spread over its solid angle; beams narrower than this count as this wide. */
const MIN_CONE_DEG = 20;

/** The intensity of a point light or spot, in scene candela. Zero when off or at brightness 0. */
export function lampIntensity(
  l: Pick<LightSource, 'kind' | 'on' | 'brightness' | 'beamAngle'>,
): number {
  if (!l.on || l.brightness <= 0) return 0;
  const lumens = LAMP_LUMENS[l.kind] * l.brightness;
  if (l.kind === 'strip') return STRIP_LUMINANCE * l.brightness;
  if (l.kind === 'spot' || l.kind === 'pendant') {
    const half = (Math.max(MIN_BEAM_ANGLE, MIN_CONE_DEG, lightBeamAngle(l)) / 2) * (Math.PI / 180);
    return (lumens * CANDELA_SCALE) / (2 * Math.PI * (1 - Math.cos(half)));
  }
  return (lumens * CANDELA_SCALE) / (4 * Math.PI);
}

/** The lamp's colour as linear RGB: its temperature, with the Moon preset's blue shift. */
export function lampColour(l: Pick<LightSource, 'preset' | 'kelvin'>): Rgb {
  const c = kelvinToLinearRgb(l.kelvin);
  return l.preset === 'moon' ? tintRgb(c, MOON_TINT) : c;
}

/** True when the lamp adds light to the scene. */
export const isLit = (l: Pick<LightSource, 'on' | 'brightness'>): boolean =>
  l.on && l.brightness > 0;
