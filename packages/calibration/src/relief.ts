import { createImage, lumaOf, type RgbaImage } from './image';

/**
 * Tangent-space slope per unit of relief strength for a 1024 px map; larger maps scale it up so
 * a baked texture looks like its preview.
 */
const SLOPE = 10;

/**
 * A tangent-space normal map (OpenGL convention: green points up the image) from the brightness
 * of `src` treated as a height field. A 3x3 Sobel filter gives the slope; `strength` (0..1)
 * scales it, and 0 gives a flat map. Edges wrap, so a tiling image gives a tiling map.
 */
export function normalMap(src: RgbaImage, strength: number): RgbaImage {
  const { width: w, height: h } = src;
  const out = createImage(w, h);
  const height = new Float32Array(w * h);
  for (let i = 0; i < height.length; i++) {
    const p = i * 4;
    height[i] = lumaOf(src.data[p]!, src.data[p + 1]!, src.data[p + 2]!);
  }
  const k = strength * SLOPE * (Math.max(w, h) / 1024);
  for (let y = 0; y < h; y++) {
    const up = ((y + h - 1) % h) * w;
    const mid = y * w;
    const down = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const l = (x + w - 1) % w;
      const r = (x + 1) % w;
      const gx =
        height[up + r]! +
        2 * height[mid + r]! +
        height[down + r]! -
        (height[up + l]! + 2 * height[mid + l]! + height[down + l]!);
      const gy =
        height[down + l]! +
        2 * height[down + x]! +
        height[down + r]! -
        (height[up + l]! + 2 * height[up + x]! + height[up + r]!);
      // image rows grow downwards while texture v grows upwards, so only x is negated
      const nx = -(gx / 8) * k;
      const ny = (gy / 8) * k;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const o = (mid + x) * 4;
      out.data[o] = (nx * inv * 0.5 + 0.5) * 255;
      out.data[o + 1] = (ny * inv * 0.5 + 0.5) * 255;
      out.data[o + 2] = (inv * 0.5 + 0.5) * 255;
      out.data[o + 3] = 255;
    }
  }
  return out;
}

/** Direction the preview light comes from, normalised: upper left and in front. */
const LIGHT = (() => {
  const v = [-0.45, 0.55, 0.7] as const;
  const n = Math.hypot(...v);
  return [v[0] / n, v[1] / n, v[2] / n] as const;
})();

/**
 * A copy of `albedo` lit by one fixed light through `normal`, for the live preview: it shows how
 * the relief catches light without needing a 3D view. A flat normal leaves the colour unchanged.
 */
export function shadeRelief(albedo: RgbaImage, normal: RgbaImage): RgbaImage {
  const out = createImage(albedo.width, albedo.height);
  const flat = LIGHT[2];
  for (let i = 0; i < albedo.data.length; i += 4) {
    const nx = normal.data[i]! / 127.5 - 1;
    const ny = normal.data[i + 1]! / 127.5 - 1;
    const nz = normal.data[i + 2]! / 127.5 - 1;
    const lit = Math.min(
      1.6,
      Math.max(0.4, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / flat),
    );
    out.data[i] = albedo.data[i]! * lit;
    out.data[i + 1] = albedo.data[i + 1]! * lit;
    out.data[i + 2] = albedo.data[i + 2]! * lit;
    out.data[i + 3] = 255;
  }
  return out;
}
