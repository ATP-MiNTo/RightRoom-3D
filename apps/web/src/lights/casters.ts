import type { Id } from '@rp/schema';

export interface CasterCandidate {
  id: Id;
  /** The lamp's strength in scene units (its intensity, so a brighter lamp ranks higher). */
  strength: number;
  /** Position in metres. */
  x: number;
  y: number;
  z: number;
}

/** Distances under this (in metres) count as this far, so a lamp at the target does not divide by 0. */
const MIN_DISTANCE = 0.25;
const TIE = 1e-9;

/**
 * Picks which lamps cast shadows: the `cap` with the largest strength / distance squared to the
 * camera target. Scores that are equal (within rounding) keep the previous choice, so a lamp does
 * not flicker in and out when two are equally good. The result is a new set; `previous` is not
 * changed.
 */
export function chooseCasters(
  candidates: readonly CasterCandidate[],
  target: { x: number; y: number; z: number },
  cap: number,
  previous: ReadonlySet<Id>,
): Set<Id> {
  if (cap <= 0 || candidates.length === 0) return new Set();
  if (candidates.length <= cap) return new Set(candidates.map((c) => c.id));
  const scored = candidates.map((c) => {
    const d2 = Math.max(
      MIN_DISTANCE * MIN_DISTANCE,
      (c.x - target.x) ** 2 + (c.y - target.y) ** 2 + (c.z - target.z) ** 2,
    );
    return { id: c.id, score: c.strength / d2 };
  });
  scored.sort((a, b) => {
    const diff = b.score - a.score;
    if (Math.abs(diff) > TIE * Math.max(a.score, b.score, 1e-12)) return diff;
    const pa = previous.has(a.id) ? 0 : 1;
    const pb = previous.has(b.id) ? 0 : 1;
    return pa - pb || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  return new Set(scored.slice(0, cap).map((s) => s.id));
}

/** True when the two sets hold the same ids. */
export function sameSet(a: ReadonlySet<Id>, b: ReadonlySet<Id>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}
