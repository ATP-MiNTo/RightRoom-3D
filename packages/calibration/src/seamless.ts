import { cloneImage, createImage, type RgbaImage } from './image';

/** Moves pixel (x, y) to ((x + dx) mod w, (y + dy) mod h). */
function roll(src: RgbaImage, dx: number, dy: number): RgbaImage {
  const { width: w, height: h } = src;
  const out = createImage(w, h);
  for (let y = 0; y < h; y++) {
    const ty = (y + dy) % h;
    for (let x = 0; x < w; x++) {
      const tx = (x + dx) % w;
      const s = (y * w + x) * 4;
      const t = (ty * w + tx) * 4;
      out.data[t] = src.data[s]!;
      out.data[t + 1] = src.data[s + 1]!;
      out.data[t + 2] = src.data[s + 2]!;
      out.data[t + 3] = src.data[s + 3]!;
    }
  }
  return out;
}

/**
 * Cross-fades the seam that runs between line `seam - 1` and line `seam` of one axis. A pixel at
 * distance d (in lines) from the seam is mixed with its mirror image across the seam, with a
 * weight falling from one half at the seam to nothing at `band`, so the two lines next to the
 * seam end up identical and the band blends out smoothly.
 */
function fadeSeam(img: RgbaImage, vertical: boolean, seam: number, band: number): void {
  const { width: w, height: h, data } = img;
  const len = vertical ? w : h;
  const lines = vertical ? h : w;
  const reach = Math.min(band, seam, len - seam);
  if (reach < 1) return;
  const stride = vertical ? 4 : w * 4;
  const lineStride = vertical ? w * 4 : 4;
  const from = new Uint8ClampedArray(2 * reach * 4);
  for (let line = 0; line < lines; line++) {
    const base = line * lineStride;
    // copy the band out so mirrored reads see the unblended values
    for (let k = 0; k < 2 * reach; k++) {
      const p = base + (seam - reach + k) * stride;
      from.set(data.subarray(p, p + 4), k * 4);
    }
    for (let k = 0; k < 2 * reach; k++) {
      const pos = seam - reach + k;
      const d = pos >= seam ? pos - seam : seam - 1 - pos;
      const weight = 0.5 * (1 - d / reach);
      const mirror = 2 * seam - 1 - pos - (seam - reach);
      const p = base + pos * stride;
      for (let c = 0; c < 4; c++)
        data[p + c] = from[k * 4 + c]! * (1 - weight) + from[mirror * 4 + c]! * weight;
    }
  }
}

/**
 * Makes an image tile without visible seams: roll it by half in both directions so its edges
 * meet in the middle, cross-fade a band of `blendWidth` (a fraction of the size, each side)
 * across those seams, and roll it back. The first and last rows and columns of the result
 * then match, so repeats join. Returns a new image.
 */
export function makeSeamless(src: RgbaImage, blendWidth: number): RgbaImage {
  const { width: w, height: h } = src;
  const sx = Math.floor(w / 2);
  const sy = Math.floor(h / 2);
  if (sx < 1 || sy < 1) return cloneImage(src);
  const rolled = roll(src, sx, sy);
  fadeSeam(rolled, true, sx, Math.round(blendWidth * w));
  fadeSeam(rolled, false, sy, Math.round(blendWidth * h));
  return roll(rolled, w - sx, h - sy);
}
