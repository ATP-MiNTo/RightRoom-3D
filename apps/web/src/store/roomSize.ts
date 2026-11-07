import { polyArea } from '@rp/geometry';
import type { Vec2 } from '@rp/schema';

export interface RoomSize {
  /** Width and depth of the bounding box of the inner polygon, in mm. */
  width: number;
  depth: number;
  /** Floor area inside the inner faces, in mm squared. */
  area: number;
}

/**
 * The size of a room measured on its inner (room-side) polygon. `RoomDerived.area` is the
 * centre-line area and is not used here.
 */
export function roomSize(inner: readonly Vec2[]): RoomSize {
  const xs = inner.map((p) => p.x);
  const ys = inner.map((p) => p.y);
  return {
    width: inner.length ? Math.max(...xs) - Math.min(...xs) : 0,
    depth: inner.length ? Math.max(...ys) - Math.min(...ys) : 0,
    area: Math.abs(polyArea(inner)),
  };
}
