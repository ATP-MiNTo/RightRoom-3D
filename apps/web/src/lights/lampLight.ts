import {
  MOON_TINT,
  illuminanceBelow,
  intensityCd,
  kelvinToLinearRgb,
  tintRgb,
  type Rgb,
} from '@rp/geometry';
import { MAX_LUMENS, MIN_LUMENS, lightBeamAngle, lightLength, type LightSource } from '@rp/schema';
import { toMetres } from '@rp/units';
import { LIGHT_LIFT, STRIP_WIDTH } from './kinds';

/**
 * Scene units per physical lux. The scene is not photometric: its ambient light and materials
 * are tuned for looks, so this is a calibration, not a constant of nature. In physical terms a lamp
 * of L lumens gives E = I / d^2 lux at distance d, where I is its candela. The renderer is
 * given I * CANDELA_SCALE, so a floor point lit with E lux shows with `E * CANDELA_SCALE` scene
 * irradiance. The Day ambient is 1.1 scene units (about 7 "lux" on this scale), so a default
 * 1600 lm ceiling lamp (about 18 lux under it at 2.65 m, 2.7 scene units) is clearly stronger
 * than Day ambient under it and far stronger than Evening (0.275) and Night (0.022).
 */
export const CANDELA_SCALE = 0.15;

/**
 * An LED strip is a RectAreaLight, which takes a luminance rather than a candela. A flat emitter
 * of area A seen from straight below has an intensity of L * A candela, and a Lambertian one that
 * puts out F lumens has I = F / pi, so L = F / (pi A). With A = length * `STRIP_WIDTH` and the
 * same `CANDELA_SCALE` as the other lamps, that is `STRIP_LUMINANCE_PER_LM_M` scene units per
 * lumen per metre of length (about 1.19: the default 800 lm, 1 m strip gets about 955). The same
 * lumens per metre keep the luminance when the length changes.
 */
export const STRIP_LUMINANCE_PER_LM_M = CANDELA_SCALE / (Math.PI * toMetres(STRIP_WIDTH));

/** The lamp's output as a three.js intensity: candela for point lights and spots, luminance for a strip. Zero when off. */
export function lampIntensity(
  l: Pick<LightSource, 'kind' | 'on' | 'lumens' | 'beamAngle' | 'length'>,
): number {
  if (!l.on || l.lumens <= 0) return 0;
  if (l.kind === 'strip') {
    return (STRIP_LUMINANCE_PER_LM_M * l.lumens) / toMetres(lightLength(l));
  }
  const cd =
    l.kind === 'spot' || l.kind === 'pendant'
      ? intensityCd({ shape: 'cone', beamDeg: lightBeamAngle(l) }, l.lumens)
      : intensityCd({ shape: 'point' }, l.lumens);
  return cd * CANDELA_SCALE;
}

/** The lamp's colour as linear RGB: its temperature, with the Moon preset's blue shift. */
export function lampColour(l: Pick<LightSource, 'preset' | 'kelvin'>): Rgb {
  const c = kelvinToLinearRgb(l.kelvin);
  return l.preset === 'moon' ? tintRgb(c, MOON_TINT) : c;
}

/** True when the lamp adds light to the scene. */
export const isLit = (l: Pick<LightSource, 'on' | 'lumens'>): boolean => l.on && l.lumens > 0;

/**
 * About how many lux the lamp puts on the floor straight below it (see `illuminanceBelow`): the
 * light's height above the floor is the anchor's height plus the lift of a floor or table lamp.
 */
export function lampLuxBelow(
  l: Pick<LightSource, 'kind' | 'lumens' | 'beamAngle' | 'length' | 'position'>,
): number {
  const heightM = toMetres(l.position.y + LIGHT_LIFT[l.kind]);
  const beam =
    l.kind === 'strip'
      ? ({ shape: 'strip', lengthM: toMetres(lightLength(l)) } as const)
      : l.kind === 'spot' || l.kind === 'pendant'
        ? ({ shape: 'cone', beamDeg: lightBeamAngle(l) } as const)
        : ({ shape: 'point' } as const);
  return illuminanceBelow(beam, l.lumens, heightM);
}

/**
 * How strongly the lit part of a fixture glows, 0.5 to 2 (emissive intensity). Perceived
 * brightness is logarithmic, so it follows the log of the lumens across their range.
 */
export function lampGlow(lumens: number): number {
  const t = Math.log(Math.max(MIN_LUMENS, Math.min(MAX_LUMENS, lumens)) / MIN_LUMENS);
  return 0.5 + (1.5 * t) / Math.log(MAX_LUMENS / MIN_LUMENS);
}

/** The brightness slider is logarithmic: this many steps cover 50 to 20000 lm. */
export const LUMENS_SLIDER_STEPS = 1000;

/** Rounds a lumen value to a figure a person would pick: 5 lm under 200, 10 under 2000, else 50. */
export function niceLumens(lm: number): number {
  const step = lm < 200 ? 5 : lm < 2000 ? 10 : 50;
  return Math.min(MAX_LUMENS, Math.max(MIN_LUMENS, Math.round(lm / step) * step));
}

/** The lumens a slider position stands for (0 is 50 lm, 1000 is 20000 lm, steady steps in between). */
export const lumensFromSlider = (pos: number): number =>
  niceLumens(MIN_LUMENS * Math.pow(MAX_LUMENS / MIN_LUMENS, pos / LUMENS_SLIDER_STEPS));

/** The slider position of a lumen value (the inverse of `lumensFromSlider`, rounded). */
export const sliderFromLumens = (lm: number): number =>
  Math.round(
    (LUMENS_SLIDER_STEPS * Math.log(Math.max(MIN_LUMENS, Math.min(MAX_LUMENS, lm)) / MIN_LUMENS)) /
      Math.log(MAX_LUMENS / MIN_LUMENS),
  );
