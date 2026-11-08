import {
  MIN_WALL_LENGTH,
  centreForInner,
  cornerKind,
  guessWinding,
  type Corner,
} from '@rp/geometry';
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

const unitOf = (a: Vec2, b: Vec2): Vec2 => ({ x: sign(b.x - a.x), y: sign(b.y - a.y) });

/** Chain nodes, then one point a step along `dir` from the last, so the next turn counts. */
function chainPoints(chain: readonly ChainWall[], start: Vec2, dir: Vec2): Vec2[] {
  const first = chain[0]?.from ?? start;
  return [first, ...chain.map((w) => w.to), { x: start.x + dir.x, y: start.y + dir.y }];
}

/** The corner at `start` between the last chain wall and a wall going `dir`, as the chain guesses it. */
export function startCorner(chain: readonly ChainWall[], start: Vec2, dir: Vec2): Corner {
  const prev = chain[chain.length - 1];
  if (!prev) return -1;
  const winding = guessWinding(chainPoints(chain, start, dir));
  const a = unitOf(prev.from, prev.to);
  if (winding === 0) return -1;
  return cornerKind(a, dir, winding);
}

/**
 * The centre-line length that gives a wall typed as `inner` its room-side length, with a start
 * corner from the turn and the far end taken as convex until the next wall turns.
 */
export function typedCentre(
  chain: readonly ChainWall[],
  start: Vec2,
  dir: Vec2,
  inner: number,
  thickness: number,
): number {
  const prev = chain[chain.length - 1];
  return centreForInner(
    inner,
    startCorner(chain, start, dir),
    prev?.thickness ?? thickness,
    -1,
    thickness,
  );
}

export interface Correction {
  /** Where the new wall starts: the old start, or the last wall's end moved to its true place. */
  start: Vec2;
  /** The node move to apply with the new wall, when the last wall's end was not right. */
  retarget: { from: Vec2; to: Vec2 } | null;
}

/**
 * A typed wall is placed with its far end taken as convex. When the next wall turns, that end is
 * known: if it is reflex, the typed wall was drawn a thickness too long (and a straight joint, half
 * a thickness). This returns the start of the next wall after moving the last wall's end to
 * where its typed length puts it.
 */
export function correctedStart(
  chain: readonly ChainWall[],
  start: Vec2,
  dir: Vec2,
  thickness: number,
): Correction {
  const none = { start, retarget: null };
  const prev = chain[chain.length - 1];
  if (!prev || prev.typed === null) return none;
  const before = chain[chain.length - 2];
  const prevDir = unitOf(prev.from, prev.to);
  const endCorner = startCorner(chain, start, dir);
  const winding = guessWinding(chainPoints(chain, start, dir));
  const startKind: Corner =
    before && winding !== 0 ? cornerKind(unitOf(before.from, before.to), prevDir, winding) : -1;
  const centre = centreForInner(
    prev.typed,
    startKind,
    before?.thickness ?? prev.thickness,
    endCorner,
    thickness,
  );
  const was = Math.abs(prev.to.x - prev.from.x) + Math.abs(prev.to.y - prev.from.y);
  if (centre === was || centre < MIN_WALL_LENGTH) return none;
  const to = { x: prev.from.x + prevDir.x * centre, y: prev.from.y + prevDir.y * centre };
  return { start: to, retarget: { from: prev.to, to } };
}

/**
 * The chain wall index where the new wall's end closes a loop of the chain: the end is within
 * `2 * thickness` of that wall's start on both axes. -1 if none, or if the loop would have fewer
 * than four walls.
 */
export function loopStartNear(chain: readonly ChainWall[], end: Vec2, tolerance: number): number {
  const k = chain.findIndex(
    (w) => Math.abs(w.from.x - end.x) <= tolerance && Math.abs(w.from.y - end.y) <= tolerance,
  );
  return k >= 0 && chain.length - k >= 3 ? k : -1;
}
