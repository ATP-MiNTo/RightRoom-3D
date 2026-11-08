import type { Vec2 } from '@rp/schema';
import { MIN_WALL_LENGTH } from './constants';
import { polyArea } from './types';

/** How a corner turns: -1 convex room corner, +1 reflex (notch) corner, 0 straight on. */
export type Corner = -1 | 0 | 1;

const sign = (n: number): number => (n > 0 ? 1 : n < 0 ? -1 : 0);

const unit = (a: Vec2, b: Vec2): Vec2 => ({ x: sign(b.x - a.x), y: sign(b.y - a.y) });
const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;

/**
 * The corner between two unit directions on a loop with this winding (the sign of its shoelace
 * area, 1 or -1). A turn the same way as the winding is convex; the other way is reflex. A
 * reversal is not a corner at all and counts as straight.
 */
export function cornerKind(prev: Vec2, next: Vec2, winding: 1 | -1): Corner {
  const c = cross(prev, next);
  if (c === 0) return 0;
  return c * winding > 0 ? -1 : 1;
}

/**
 * The winding an open chain most likely has. A closed rectilinear room turns by (right turns minus
 * left turns) = 4 the same way, so the sign of the running turn count is the winding, and a tie
 * keeps the previous guess. The first turn is taken as convex. 0 while the chain has not turned.
 */
export function guessWinding(points: readonly Vec2[]): 1 | -1 | 0 {
  let net = 0;
  let w = 0;
  for (let i = 1; i + 1 < points.length; i++) {
    const c = sign(cross(unit(points[i - 1]!, points[i]!), unit(points[i]!, points[i + 1]!)));
    if (c === 0) continue;
    net += c;
    if (net !== 0) w = sign(net);
    else if (w === 0) w = c;
  }
  return w === 1 ? 1 : w === -1 ? -1 : 0;
}

/**
 * The centre-line length that gives a wall this room-side (inner) length, given the corner at
 * each end and the thickness of the wall on the far side of each corner. A convex corner takes
 * half the neighbour's thickness off the inner face, a reflex corner adds it.
 */
export function centreForInner(
  inner: number,
  startCorner: Corner,
  startNeighbourThickness: number,
  endCorner: Corner,
  endNeighbourThickness: number,
): number {
  return (
    inner - (startCorner * startNeighbourThickness) / 2 - (endCorner * endNeighbourThickness) / 2
  );
}

/** The inner length of a wall: the inverse of `centreForInner`. */
export function innerForCentre(
  centre: number,
  startCorner: Corner,
  startNeighbourThickness: number,
  endCorner: Corner,
  endNeighbourThickness: number,
): number {
  return (
    centre + (startCorner * startNeighbourThickness) / 2 + (endCorner * endNeighbourThickness) / 2
  );
}

export type TypedFit = { points: Vec2[] } | { error: string };

/**
 * Refits a closed, orthogonal loop so every typed wall has exactly its typed room-side length.
 *
 * `points[i]` to `points[i + 1]` (wrapping) is wall i, `typed[i]` its wanted inner length in mm
 * (null when it was not typed) and `thickness[i]` its thickness. Directions never change. The
 * walls are walked in order from `points[0]`, which stays put: a typed wall gets the centre
 * length its corners require, any other wall keeps its centre length. The last wall closes the
 * loop, so it takes whatever length is left; it must still run the same way, and when it was
 * typed that length must be the typed one. Returns the new points, or an error when the
 * typed lengths cannot all hold, a wall would get shorter than `minLength` or have no room-side
 * face left.
 */
export function fitTypedLoop(
  points: readonly Vec2[],
  typed: readonly (number | null)[],
  thickness: readonly number[],
  minLength: number = MIN_WALL_LENGTH,
): TypedFit {
  const n = points.length;
  if (n < 3 || typed.length !== n || thickness.length !== n) {
    return { error: 'The loop needs one typed length and thickness per wall' };
  }
  const dir = points.map((p, i) => unit(p, points[(i + 1) % n]!));
  if (dir.some((d) => d.x !== 0 && d.y !== 0) || dir.some((d) => d.x === 0 && d.y === 0)) {
    return { error: 'The loop must be made of axis-aligned walls' };
  }
  const winding = sign(polyArea(points));
  if (winding === 0) return { error: 'The loop encloses no area' };
  const w: 1 | -1 = winding > 0 ? 1 : -1;
  const kind: Corner[] = dir.map((d, i) => {
    const prev = dir[(i + n - 1) % n]!;
    return dot(prev, d) < 0 ? 0 : cornerKind(prev, d, w);
  });
  if (dir.some((d, i) => dot(dir[(i + n - 1) % n]!, d) < 0)) {
    return { error: 'The loop doubles back on itself' };
  }
  const wallAt = (i: number) => (i + n) % n;
  const centre = (i: number): number =>
    Math.abs(points[wallAt(i + 1)]!.x - points[i]!.x) +
    Math.abs(points[wallAt(i + 1)]!.y - points[i]!.y);
  const wanted = (i: number): number => {
    const t = typed[i];
    if (t === null || t === undefined) return centre(i);
    return centreForInner(
      t,
      kind[i]!,
      thickness[wallAt(i - 1)]!,
      kind[wallAt(i + 1)]!,
      thickness[wallAt(i + 1)]!,
    );
  };

  const lens = Array.from({ length: n - 1 }, (_, i) => wanted(i));
  const unkept = { error: 'The typed lengths cannot all be kept' };
  // Along the axis the closing wall does not run on, the last untyped wall takes any gap.
  const closingVertical = dir[n - 1]!.x === 0;
  const axisOf = (i: number): number => (closingVertical ? dir[i]!.x : dir[i]!.y);
  let gap = 0;
  for (let i = 0; i < n - 1; i++) gap += axisOf(i) * lens[i]!;
  if (gap !== 0) {
    let j = n - 2;
    while (j >= 0 && (axisOf(j) === 0 || (typed[j] !== null && typed[j] !== undefined))) j--;
    if (j < 0) return unkept;
    lens[j] = lens[j]! - axisOf(j) * gap;
    if (lens[j]! <= 0) return unkept;
  }
  const out: Vec2[] = [{ x: points[0]!.x, y: points[0]!.y }];
  for (let i = 0; i < n - 1; i++) {
    const p = out[i]!;
    out.push({ x: p.x + dir[i]!.x * lens[i]!, y: p.y + dir[i]!.y * lens[i]! });
  }
  // The last wall runs from the last point back to the start and must keep its direction.
  const last = out[n - 1]!;
  const home = points[0]!;
  const d = dir[n - 1]!;
  const closes = d.x === 0 ? last.x === home.x : last.y === home.y;
  const closing = d.x === 0 ? (home.y - last.y) * d.y : (home.x - last.x) * d.x;
  if (!closes || closing <= 0) return unkept;
  const lastTyped = typed[n - 1];
  if (lastTyped !== null && lastTyped !== undefined && closing !== wanted(n - 1)) return unkept;

  const centres = out.map((p, i) => {
    const q = out[wallAt(i + 1)]!;
    return Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
  });
  for (let i = 0; i < n; i++) {
    const inner = innerForCentre(
      centres[i]!,
      kind[i]!,
      thickness[wallAt(i - 1)]!,
      kind[wallAt(i + 1)]!,
      thickness[wallAt(i + 1)]!,
    );
    if (centres[i]! < minLength || inner < 1) {
      return { error: 'The typed lengths would leave a wall too short' };
    }
  }
  return { points: out };
}
