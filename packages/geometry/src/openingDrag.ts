import type { Vec2 } from '@rp/schema';
import { roundMm, type Mm } from '@rp/units';

/**
 * Distance along a wall from its start node to the point's projection on the wall axis.
 * Walls are orthogonal, so the axis is x for a horizontal wall and y for a vertical one.
 * Positive towards the end node.
 */
export function wallAxisU(a: Vec2, b: Vec2, p: Vec2): number {
  return a.y === b.y ? (p.x - a.x) * Math.sign(b.x - a.x) : (p.y - a.y) * Math.sign(b.y - a.y);
}

/** Offset of an opening dragged by `delta` from `startOffset`, kept inside the wall. */
export function dragOpeningOffset(
  startOffset: Mm,
  delta: number,
  width: Mm,
  wallLength: Mm,
  grid: Mm,
): Mm {
  const raw = startOffset + delta;
  const snapped = grid > 0 ? Math.round(raw / grid) * grid : raw;
  const max = Math.max(0, wallLength - width);
  return roundMm(Math.min(Math.max(snapped, 0), max));
}
