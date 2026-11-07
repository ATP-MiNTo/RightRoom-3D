export interface TiltedExtent {
  /** Plan width (local x) of the centred box that holds the tilted object. */
  w: number;
  /** Plan depth (local z) of the same box. */
  d: number;
  /** Lowest point above the origin; negative when the object dips below it. */
  lo: number;
  /** Highest point above the origin. */
  hi: number;
}

const CLEAN = 1e6;
const clean = (n: number): number => Math.round(n * CLEAN) / CLEAN;

/**
 * Conservative box of an object of `size` (origin at the bottom centre of its footprint) leaned
 * by `tiltDeg` about local x and `pivotDeg` about local z, before the yaw. The eight corners
 * of the unrotated box are rotated about the origin the way three.js does it (pivot first,
 * then tilt), and the extremes give the box: `w` and `d` are centred on the origin, `lo` and
 * `hi` are heights above it. Zero tilt and pivot return the size unchanged.
 */
export function tiltedExtent(
  size: { w: number; d: number; h: number },
  tiltDeg: number,
  pivotDeg: number,
): TiltedExtent {
  if (tiltDeg === 0 && pivotDeg === 0) return { w: size.w, d: size.d, lo: 0, hi: size.h };
  const a = (tiltDeg * Math.PI) / 180;
  const b = (pivotDeg * Math.PI) / 180;
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  let maxX = 0;
  let maxZ = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (const sx of [-1, 1])
    for (const y of [0, size.h])
      for (const sz of [-1, 1]) {
        const x0 = (sx * size.w) / 2;
        const z0 = (sz * size.d) / 2;
        // pivot about z, then tilt about x
        const x1 = x0 * cb - y * sb;
        const y1 = x0 * sb + y * cb;
        const y2 = y1 * ca - z0 * sa;
        const z2 = y1 * sa + z0 * ca;
        maxX = Math.max(maxX, Math.abs(x1));
        maxZ = Math.max(maxZ, Math.abs(z2));
        lo = Math.min(lo, y2);
        hi = Math.max(hi, y2);
      }
  return { w: clean(maxX * 2), d: clean(maxZ * 2), lo: clean(lo), hi: clean(hi) };
}
