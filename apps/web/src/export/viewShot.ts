/** Sizes for the 3D view screenshot. Pure. */

export const SHOT_PRESETS = {
  hd: { width: 1920, height: 1080, label: '1920 x 1080 (1080p)' },
  uhd: { width: 3840, height: 2160, label: '3840 x 2160 (4K)' },
} as const;
export type ShotPreset = keyof typeof SHOT_PRESETS | 'custom';

export const MIN_SHOT_SIDE = 16;
/** No side over this, whatever the graphics card allows. */
export const MAX_SHOT_SIDE = 8192;
/** No more pixels than this in one screenshot (a bit over 4.5 times 4K), to protect memory. */
export const MAX_SHOT_PIXELS = 40_000_000;

export type ShotSize = { ok: true; width: number; height: number } | { ok: false; message: string };

/** Checks a typed custom size: whole pixels, each side and the area within the caps. */
export function checkShotSize(width: number, height: number): ShotSize {
  if (!Number.isInteger(width) || !Number.isInteger(height))
    return { ok: false, message: 'Width and height must be whole pixels.' };
  if (width < MIN_SHOT_SIDE || height < MIN_SHOT_SIDE)
    return { ok: false, message: `Width and height must be at least ${MIN_SHOT_SIDE} px.` };
  if (width > MAX_SHOT_SIDE || height > MAX_SHOT_SIDE)
    return { ok: false, message: `Width and height can be at most ${MAX_SHOT_SIDE} px.` };
  if (width * height > MAX_SHOT_PIXELS)
    return {
      ok: false,
      message: `That is over ${MAX_SHOT_PIXELS / 1_000_000} megapixels; choose a smaller size.`,
    };
  return { ok: true, width, height };
}

/**
 * The message for a size the graphics card cannot draw (`limit` is the smallest of its texture,
 * renderbuffer and viewport limits), or null when it can.
 */
export function deviceShotLimit(width: number, height: number, limit: number): string | null {
  return width > limit || height > limit
    ? `This graphics card can draw at most ${limit} px per side; choose a smaller size.`
    : null;
}
