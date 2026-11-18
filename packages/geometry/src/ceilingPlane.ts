export interface PlanePoint {
  x: number;
  /** Height. */
  y: number;
  /** The plan's y axis. */
  z: number;
}

/**
 * The height of the plane through three points at the plan point (x, z), or null when the plane
 * is vertical (or the points are collinear) and has no single height there.
 */
export function planeHeightAt(
  points: readonly [PlanePoint, PlanePoint, PlanePoint],
  x: number,
  z: number,
): number | null {
  const [p0, p1, p2] = points;
  const ux = p1.x - p0.x;
  const uy = p1.y - p0.y;
  const uz = p1.z - p0.z;
  const vx = p2.x - p0.x;
  const vy = p2.y - p0.y;
  const vz = p2.z - p0.z;
  // normal = u x v; the plane is n . (q - p0) = 0, solved for the height
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  if (Math.abs(ny) < 1e-9) return null;
  return p0.y - (nx * (x - p0.x) + nz * (z - p0.z)) / ny;
}
