import type { Id, Vec2 } from '@rp/schema';
import type { Mm } from '@rp/units';
import { DEFAULT_CEILING_MM } from './constants';
import type { WallShape } from './footprints';
import { pointInPoly } from './polyBoolean';
import type { Poly } from './types';

export interface SectionHeight {
  polygon: Poly;
  height: Mm;
}

/** A stretch of wall, in distance along the centre line from the start node, with one height. */
export interface WallPiece {
  wallId: Id;
  u0: number;
  u1: number;
  heightMm: Mm;
}

/**
 * Splits a wall wherever a ceiling section edge crosses it. A piece takes the taller of the
 * ceilings on its two sides, so a wall on a step reaches the higher ceiling.
 */
export function wallPieces(shape: WallShape, sections: readonly SectionHeight[]): WallPiece[] {
  const uMin = -shape.extStart;
  const uMax = shape.length + shape.extEnd;
  const horizontal = shape.d.y === 0;
  const half = shape.thickness / 2;
  const cuts = new Set<number>();
  for (const s of sections) {
    for (let i = 0; i < s.polygon.length; i++) {
      const a = s.polygon[i]!;
      const b = s.polygon[(i + 1) % s.polygon.length]!;
      // Only edges running across the wall can split it.
      if (horizontal ? a.x !== b.x : a.y !== b.y) continue;
      const across = horizontal ? a.y : a.x;
      const acrossB = horizontal ? b.y : b.x;
      const wallAcross = horizontal ? shape.origin.y : shape.origin.x;
      // Section edges stop at the wall faces, so touching the band counts as crossing it.
      if (
        Math.max(across, acrossB) < wallAcross - half ||
        Math.min(across, acrossB) > wallAcross + half
      )
        continue;
      const along = horizontal ? a.x : a.y;
      const u =
        (along - (horizontal ? shape.origin.x : shape.origin.y)) *
        (horizontal ? shape.d.x : shape.d.y);
      if (u > uMin && u < uMax) cuts.add(u);
    }
  }
  const stops = [uMin, ...[...cuts].sort((p, q) => p - q), uMax];
  const pieces: WallPiece[] = [];
  const reach = half + 5;
  for (let i = 0; i + 1 < stops.length; i++) {
    const u0 = stops[i]!;
    const u1 = stops[i + 1]!;
    // Probe where the inner faces exist: corner overhangs have no room beside them.
    const lo = half + 5;
    const hi = shape.length - half - 5;
    const mid = hi > lo ? Math.min(hi, Math.max(lo, (u0 + u1) / 2)) : (u0 + u1) / 2;
    const c: Vec2 = { x: shape.origin.x + shape.d.x * mid, y: shape.origin.y + shape.d.y * mid };
    const probes = [1, -1].map((side) => ({
      x: c.x + shape.n.x * reach * side,
      y: c.y + shape.n.y * reach * side,
    }));
    let height = 0;
    for (const s of sections) {
      if (probes.some((p) => pointInPoly(s.polygon, p.x, p.y))) height = Math.max(height, s.height);
    }
    pieces.push({ wallId: shape.wallId, u0, u1, heightMm: height || DEFAULT_CEILING_MM });
  }
  return pieces;
}
