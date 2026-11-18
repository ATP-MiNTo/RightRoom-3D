import { linearToSrgb, srgbToLinear, type RgbaImage } from './image';
import type { Pt } from './homography';

export interface Gain {
  r: number;
  g: number;
  b: number;
}

export const MAX_GAIN = 16;
const MIN_GAIN = 1 / MAX_GAIN;

/**
 * The per-channel gain that makes the area around `point` (0..1 image coordinates, a square of
 * half-size `radius` pixels) neutral grey: each channel's mean in linear light is scaled to the
 * mean of the three, so the area keeps its brightness and loses its tint.
 */
export function neutralGain(img: RgbaImage, point: Pt, radius = 4): Gain {
  const cx = Math.round(point.x * img.width - 0.5);
  const cy = Math.round(point.y * img.height - 0.5);
  const x0 = Math.max(0, cx - radius);
  const x1 = Math.min(img.width - 1, cx + radius);
  const y0 = Math.max(0, cy - radius);
  const y1 = Math.min(img.height - 1, cy + radius);
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * img.width + x) * 4;
      r += srgbToLinear(img.data[i]!);
      g += srgbToLinear(img.data[i + 1]!);
      b += srgbToLinear(img.data[i + 2]!);
      n++;
    }
  }
  if (n === 0) return { r: 1, g: 1, b: 1 };
  r /= n;
  g /= n;
  b /= n;
  const target = (r + g + b) / 3;
  if (target < 1e-5) return { r: 1, g: 1, b: 1 };
  const gain = (c: number) => Math.min(MAX_GAIN, Math.max(MIN_GAIN, target / Math.max(c, 1e-6)));
  return { r: gain(r), g: gain(g), b: gain(b) };
}

/** Multiplies every pixel by the gain and the exposure, in linear light. Changes `img`. */
export function applyLight(img: RgbaImage, gain: Gain, exposure: number): void {
  if (gain.r === 1 && gain.g === 1 && gain.b === 1 && exposure === 1) return;
  const gr = gain.r * exposure;
  const gg = gain.g * exposure;
  const gb = gain.b * exposure;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = linearToSrgb(srgbToLinear(d[i]!) * gr);
    d[i + 1] = linearToSrgb(srgbToLinear(d[i + 1]!) * gg);
    d[i + 2] = linearToSrgb(srgbToLinear(d[i + 2]!) * gb);
  }
}
