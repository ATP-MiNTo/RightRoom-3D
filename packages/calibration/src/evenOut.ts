import { lumaOf, type RgbaImage } from './image';

/** Long side of the grid the brightness is measured on; the blur is far too wide to need more. */
const GRID = 128;
const MIN_FACTOR = 0.25;
const MAX_FACTOR = 4;

/**
 * Box blur of a `w` x `h` float grid with edge clamping: a horizontal then a vertical running
 * sum, so the cost does not depend on the radius. Repeated `passes` times (3 approximates a
 * Gaussian).
 */
export function boxBlur(
  src: Float32Array,
  w: number,
  h: number,
  radius: number,
  passes = 1,
): Float32Array {
  const cur = new Float32Array(src);
  const tmp = new Float32Array(src.length);
  const size = 2 * radius + 1;
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += cur[row + Math.min(w - 1, Math.max(0, k))]!;
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / size;
        sum += cur[row + Math.min(w - 1, x + radius + 1)]! - cur[row + Math.max(0, x - radius)]!;
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += tmp[Math.min(h - 1, Math.max(0, k)) * w + x]!;
      for (let y = 0; y < h; y++) {
        cur[y * w + x] = sum / size;
        sum +=
          tmp[Math.min(h - 1, y + radius + 1) * w + x]! - tmp[Math.max(0, y - radius) * w + x]!;
      }
    }
  }
  return cur;
}

/**
 * Flattens large brightness gradients: each pixel is multiplied by mean / blurred brightness,
 * blended in by `strength` (0 does nothing). The brightness is measured on a coarse grid
 * (about 128 px on the long side) and read back bilinearly, so the cost is linear in the pixel
 * count whatever the resolution. Changes `img`.
 */
export function evenOut(img: RgbaImage, strength: number): void {
  if (strength <= 0) return;
  const { width, height, data } = img;
  const cell = Math.max(1, Math.ceil(Math.max(width, height) / GRID));
  const gw = Math.max(1, Math.ceil(width / cell));
  const gh = Math.max(1, Math.ceil(height / cell));
  const grid = new Float32Array(gw * gh);
  const count = new Float32Array(gw * gh);
  for (let y = 0; y < height; y++) {
    const gy = Math.floor(y / cell) * gw;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const g = gy + Math.floor(x / cell);
      grid[g]! += lumaOf(data[i]!, data[i + 1]!, data[i + 2]!);
      count[g]!++;
    }
  }
  let total = 0;
  for (let i = 0; i < grid.length; i++) {
    total += grid[i]!;
    grid[i] = grid[i]! / count[i]!;
  }
  const mean = total / (width * height);
  const radius = Math.max(1, Math.round(Math.min(gw, gh) / 4));
  const blur = boxBlur(grid, gw, gh, radius, 3);
  const s = Math.min(1, strength);
  for (let y = 0; y < height; y++) {
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(gh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(gw - 1, x0 + 1);
      const tx = fx - x0;
      const local =
        (blur[y0 * gw + x0]! * (1 - tx) + blur[y0 * gw + x1]! * tx) * (1 - ty) +
        (blur[y1 * gw + x0]! * (1 - tx) + blur[y1 * gw + x1]! * tx) * ty;
      const full = Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, mean / Math.max(local, 1e-4)));
      const f = 1 + (full - 1) * s;
      const i = (y * width + x) * 4;
      data[i] = data[i]! * f;
      data[i + 1] = data[i + 1]! * f;
      data[i + 2] = data[i + 2]! * f;
    }
  }
}
