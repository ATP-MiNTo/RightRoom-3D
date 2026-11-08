import { cornerKind, guessWinding } from '@rp/geometry';
import type { Vec2 } from '@rp/schema';
import type { TypedChainWall } from '../../store/actions';

/** A wall of the chain being drawn, with the thickness it was drawn at. */
export interface ChainWall extends TypedChainWall {
  thickness: number;
}

const sign = (n: number): number => (n > 0 ? 1 : n < 0 ? -1 : 0);

/**
 * The room-side length the wall from `start` to `end` will have once its room closes, as far as
 * the chain so far can tell. The corner at `start` is known from the turn, if the winding of the
 * chain can be guessed from its turns; the corner at `end` is not known yet and is taken as
 * convex, as is a start that cannot be told. With no winding to go on this is the centre length
 * minus one thickness, which is exactly right for a rectangle.
 */
export function predictedInner(
  chain: readonly ChainWall[],
  start: Vec2,
  end: Vec2,
  thickness: number,
): number {
  const centre = Math.round(Math.hypot(end.x - start.x, end.y - start.y));
  const prev = chain[chain.length - 1];
  let corner = -1;
  let neighbour = thickness;
  if (prev) {
    const winding = guessWinding([chain[0]!.from, ...chain.map((w) => w.to)]);
    const a = { x: sign(prev.to.x - prev.from.x), y: sign(prev.to.y - prev.from.y) };
    const b = { x: sign(end.x - start.x), y: sign(end.y - start.y) };
    if (winding !== 0 && (b.x !== 0 || b.y !== 0)) {
      corner = cornerKind(a, b, winding);
      neighbour = prev.thickness;
    }
  }
  return centre + (corner * neighbour) / 2 - thickness / 2;
}

/** The index in `walls` where the loop closed by the last wall starts, or -1 if it closed none. */
export function loopStart(walls: readonly TypedChainWall[]): number {
  const last = walls[walls.length - 1];
  if (!last) return -1;
  return walls.findIndex((w) => w.from.x === last.to.x && w.from.y === last.to.y);
}
