/** A colour as linear sRGB, each channel from 0 to 1. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** The range the blackbody fit below is valid for (the app's own range is narrower). */
const FIT_MIN = 1667;
const FIT_MAX = 25000;

/**
 * The colour of a black body at `kelvin`, as linear sRGB scaled so its brightest channel is 1.
 * Uses the Kim et al. cubic fit of the Planckian locus in CIE xy (1667 to 25000 K, input outside
 * it is clamped), then the sRGB primaries. 6500 K is close to white, 2700 K is orange, 10000 K is
 * pale blue. Only the hue is returned: brightness is set separately.
 */
export function kelvinToLinearRgb(kelvin: number): Rgb {
  const t = Math.min(FIT_MAX, Math.max(FIT_MIN, kelvin));
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    t <= 4000
      ? -0.2661239e9 / t3 - 0.2343589e6 / t2 + 0.8776956e3 / t + 0.17991
      : -3.0258469e9 / t3 + 2.1070379e6 / t2 + 0.2226347e3 / t + 0.24039;
  const y =
    t <= 2222
      ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683
      : t <= 4000
        ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  // XYZ with Y = 1
  const X = x / y;
  const Z = (1 - x - y) / y;
  const r = Math.max(0, 3.2406 * X - 1.5372 - 0.4986 * Z);
  const g = Math.max(0, -0.9689 * X + 1.8758 + 0.0415 * Z);
  const b = Math.max(0, 0.0557 * X - 0.204 + 1.057 * Z);
  const peak = Math.max(r, g, b);
  return { r: r / peak, g: g / peak, b: b / peak };
}

/** Multiplies a colour channel by channel, then scales it so its brightest channel is 1 again. */
export function tintRgb(c: Rgb, tint: Rgb): Rgb {
  const r = c.r * tint.r;
  const g = c.g * tint.g;
  const b = c.b * tint.b;
  const peak = Math.max(r, g, b) || 1;
  return { r: r / peak, g: g / peak, b: b / peak };
}

/**
 * The blue shift applied to the Moon preset on top of its 4100 K, which is a warm white by
 * itself. After it the colour is distinctly blue: blue leads, red is about half of it.
 */
export const MOON_TINT: Rgb = { r: 0.3, g: 0.55, b: 1.4 };
