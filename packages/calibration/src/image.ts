/** An RGBA, 8 bits per channel, row-major pixel buffer. The pipeline's only image type. */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export function createImage(width: number, height: number): RgbaImage {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

export const cloneImage = (img: RgbaImage): RgbaImage => ({
  width: img.width,
  height: img.height,
  data: new Uint8ClampedArray(img.data),
});

/** sRGB byte -> linear light, 0..1. */
const TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const LUT_SIZE = 4096;
/** Linear light (sampled in 4096 steps) -> sRGB byte. */
const TO_SRGB = new Uint8ClampedArray(LUT_SIZE + 1);
for (let i = 0; i <= LUT_SIZE; i++) {
  const l = i / LUT_SIZE;
  const c = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  TO_SRGB[i] = Math.round(c * 255);
}

export const srgbToLinear = (byte: number): number => TO_LINEAR[byte & 255]!;

/** Clamps to 0..1 first, so over-exposed values saturate instead of wrapping. */
export const linearToSrgb = (linear: number): number =>
  TO_SRGB[Math.round(Math.min(1, Math.max(0, linear)) * LUT_SIZE)]!;

/** Rec. 709 luma of an 8-bit pixel, 0..1, on the stored (gamma) values. */
export const lumaOf = (r: number, g: number, b: number): number =>
  (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/**
 * Area-averaging downscale so the long side is at most `maxSide`. Returns the input when it
 * already fits. Separable: a horizontal pass then a vertical pass, each O(n).
 */
export function downscale(src: RgbaImage, maxSide: number): RgbaImage {
  const long = Math.max(src.width, src.height);
  if (long <= maxSide) return src;
  const k = maxSide / long;
  const w = Math.max(1, Math.round(src.width * k));
  const h = Math.max(1, Math.round(src.height * k));
  const mid = createImage(w, src.height);
  averageAxis(src, mid, true);
  const out = createImage(w, h);
  averageAxis(mid, out, false);
  return out;
}

function averageAxis(src: RgbaImage, dst: RgbaImage, horizontal: boolean): void {
  const inLen = horizontal ? src.width : src.height;
  const outLen = horizontal ? dst.width : dst.height;
  const lines = horizontal ? src.height : src.width;
  const step = inLen / outLen;
  const stride = horizontal ? 4 : src.width * 4;
  const dstStride = horizontal ? 4 : dst.width * 4;
  for (let line = 0; line < lines; line++) {
    const srcBase = horizontal ? line * src.width * 4 : line * 4;
    const dstBase = horizontal ? line * dst.width * 4 : line * 4;
    for (let o = 0; o < outLen; o++) {
      const from = o * step;
      const to = from + step;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let i = Math.floor(from); i < Math.min(inLen, Math.ceil(to)); i++) {
        const wgt = Math.min(i + 1, to) - Math.max(i, from);
        const p = srcBase + i * stride;
        r += src.data[p]! * wgt;
        g += src.data[p + 1]! * wgt;
        b += src.data[p + 2]! * wgt;
        a += src.data[p + 3]! * wgt;
      }
      const q = dstBase + o * dstStride;
      dst.data[q] = r / step;
      dst.data[q + 1] = g / step;
      dst.data[q + 2] = b / step;
      dst.data[q + 3] = a / step;
    }
  }
}
