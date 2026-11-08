import type { Id, MakerKind, MakerShape, Rot3, Size, Vec3 } from '@rp/schema';

/** Segments around a cylinder and across a sphere in the 3D maker. */
export const MAKER_SEGMENTS = 32;
export const MAKER_COLORS = ['#c8a27a', '#8aa4c8', '#9cc89a', '#d49a9a', '#c8c28a'] as const;
export const SUBTRACT_COLOR = '#cc4444';

const DEG = Math.PI / 180;

/**
 * Column-major 4x4 for a shape: translation by `position` after the rotation. Euler order is XYZ
 * (three.js default), in degrees. Lengths stay in mm; metres are only used at the three.js boundary.
 */
export function shapeMatrix(position: Vec3, rotation: Rot3): number[] {
  const a = Math.cos(rotation.x * DEG);
  const b = Math.sin(rotation.x * DEG);
  const c = Math.cos(rotation.y * DEG);
  const d = Math.sin(rotation.y * DEG);
  const e = Math.cos(rotation.z * DEG);
  const f = Math.sin(rotation.z * DEG);
  const ae = a * e;
  const af = a * f;
  const be = b * e;
  const bf = b * f;
  return [
    c * e, af + be * d, bf - ae * d, 0,
    -c * f, ae - bf * d, be + af * d, 0,
    d, -b * c, a * c, 0,
    position.x, position.y, position.z, 1,
  ]; // prettier-ignore
}

/** Height of a shape before rotation. */
export function shapeHeight(s: MakerShape): number {
  return s.kind === 'box' ? s.size.y : s.kind === 'cylinder' ? s.height : s.radius * 2;
}

/** A new shape at the origin, standing on the floor (y is half its height). */
export function newMakerShape(
  kind: MakerKind,
  id: Id,
  color: string = MAKER_COLORS[0],
): MakerShape {
  const base = {
    id,
    rotation: { x: 0, y: 0, z: 0 },
    color,
    operation: 'add' as const,
  };
  const at = (h: number) => ({ x: 0, y: Math.round(h / 2), z: 0 });
  if (kind === 'box') return { ...base, kind, size: { x: 400, y: 400, z: 400 }, position: at(400) };
  if (kind === 'cylinder') return { ...base, kind, radius: 200, height: 400, position: at(400) };
  return { ...base, kind, radius: 200, position: at(400) };
}

export interface MakerBounds {
  min: Vec3;
  max: Vec3;
}

/** Bounds of xyz-interleaved positions (stride `stride`), or null when there are none. */
export function boundsOfPositions(positions: ArrayLike<number>, stride = 3): MakerBounds | null {
  if (positions.length < 3) return null;
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (let i = 0; i + 2 < positions.length; i += stride) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    if (x < min.x) min.x = x;
    if (y < min.y) min.y = y;
    if (z < min.z) min.z = z;
    if (x > max.x) max.x = x;
    if (y > max.y) max.y = y;
    if (z > max.z) max.z = z;
  }
  return { min, max };
}

/**
 * True when a boolean result has nothing in it: no triangles, or no extent on some axis (a sliver
 * that is not a solid). `extentMm` is the smallest extent that counts as a solid.
 */
export function isEmptyResult(
  triVerts: ArrayLike<number>,
  bounds: MakerBounds | null,
  extentMm = 0.5,
): boolean {
  if (triVerts.length === 0 || !bounds) return true;
  return (
    bounds.max.x - bounds.min.x < extentMm ||
    bounds.max.y - bounds.min.y < extentMm ||
    bounds.max.z - bounds.min.z < extentMm
  );
}

/** Translation that puts the bottom centre of the footprint at the origin (item origin rule). */
export function recentreOffset(b: MakerBounds): Vec3 {
  return { x: 0 - (b.min.x + b.max.x) / 2, y: 0 - b.min.y, z: 0 - (b.min.z + b.max.z) / 2 };
}

/** Integer-mm item dimensions of a result: w along x, d along z, h along y; at least 1 each. */
export function bakedDims(b: MakerBounds): Size {
  const len = (lo: number, hi: number) => Math.max(1, Math.round(hi - lo));
  return { w: len(b.min.x, b.max.x), d: len(b.min.z, b.max.z), h: len(b.min.y, b.max.y) };
}
