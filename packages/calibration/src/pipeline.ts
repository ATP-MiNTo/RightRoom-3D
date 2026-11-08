import type { CalibrationSettings } from '@rp/schema';
import type { Mm } from '@rp/units';
import { applyLight } from './light';
import { adjustHueSaturation } from './colour';
import { evenOut } from './evenOut';
import type { RgbaImage } from './image';
import { isValidQuad, toPixels, type Quad } from './homography';
import { normalMap } from './relief';
import { flatten } from './resample';
import { makeSeamless } from './seamless';

/** Longest side of the working copy the live preview runs on. */
export const PREVIEW_SIDE = 1024;
/** Longest side of a baked texture. */
export const MAX_TEXTURE_SIDE = 4096;

export interface CalibrationOutput {
  albedo: RgbaImage;
  /** Absent when relief is 0. */
  normal: RgbaImage | null;
}

/** Output pixel size for a flattened area of `realSize`: the aspect of the real size, long side `side`. */
export function outputSize(realSize: { w: Mm; h: Mm }, side: number): { w: number; h: number } {
  const k = side / Math.max(realSize.w, realSize.h);
  return {
    w: Math.max(1, Math.round(realSize.w * k)),
    h: Math.max(1, Math.round(realSize.h * k)),
  };
}

/**
 * The full calibration, in the order of the tech spec: (1) perspective flattening to the real
 * aspect ratio, (2) the scale is `realSize`, which fixes that aspect, (3) neutral light gain and
 * exposure, (4) even out, (5) hue and saturation, (6) seamless, (7) relief normal map. Roughness
 * is a scalar on the material and plays no part here. The photo is not changed.
 *
 * `side` caps the output's long side; it never exceeds the photo's own resolution along the
 * quad, so a small photo is not blown up.
 */
export function calibrate(
  photo: RgbaImage,
  settings: CalibrationSettings,
  realSize: { w: Mm; h: Mm },
  side: number,
): CalibrationOutput {
  const quad = toPixels(settings.perspective.corners, photo.width, photo.height);
  const usable: Quad = isValidQuad(quad)
    ? quad
    : [
        { x: 0, y: 0 },
        { x: photo.width, y: 0 },
        { x: photo.width, y: photo.height },
        { x: 0, y: photo.height },
      ];
  const edge = Math.max(
    Math.hypot(usable[1].x - usable[0].x, usable[1].y - usable[0].y),
    Math.hypot(usable[3].x - usable[2].x, usable[3].y - usable[2].y),
    Math.hypot(usable[3].x - usable[0].x, usable[3].y - usable[0].y),
    Math.hypot(usable[2].x - usable[1].x, usable[2].y - usable[1].y),
  );
  const size = outputSize(realSize, Math.max(16, Math.min(side, Math.ceil(edge))));
  let img = flatten(photo, usable, size.w, size.h);
  applyLight(img, settings.neutralLight.gain, settings.neutralLight.exposure);
  evenOut(img, settings.evenOut);
  adjustHueSaturation(img, settings.hue, settings.saturation);
  if (settings.seamless.on) img = makeSeamless(img, settings.seamless.blendWidth);
  const normal = settings.relief > 0 ? normalMap(img, settings.relief) : null;
  return { albedo: img, normal };
}
