import {
  DEFAULT_CEILING_MM,
  orthoIntersectAll,
  orthoIntersectionArea,
  totalArea,
  type Poly,
} from '@rp/geometry';
import type { CeilingSection, Id } from '@rp/schema';

/** A section that overlaps a room, with the part of it that lies inside the room. */
export interface RoomSection {
  id: Id;
  section: CeilingSection;
  /** The pieces of the section inside the room's inner polygon. */
  inside: Poly[];
  /** Area of `inside`, in mm squared. */
  area: number;
  /** Bounding box of `inside`. */
  width: number;
  depth: number;
}

const topLeft = (polys: readonly Poly[]): { x: number; y: number } => {
  const pts = polys.flat();
  return { x: Math.min(...pts.map((p) => p.x)), y: Math.min(...pts.map((p) => p.y)) };
};

/**
 * The sections that overlap the room (more than zero area inside its inner polygon), in a stable
 * reading order: by the top-left of the whole section (y, then x), then id. The display numbers
 * them from 1 in this order.
 */
export function sectionsInRoom(
  ceilings: Record<Id, CeilingSection>,
  inner: readonly { x: number; y: number }[],
): RoomSection[] {
  const rows: (RoomSection & { y: number; x: number })[] = [];
  for (const section of Object.values(ceilings)) {
    if (orthoIntersectionArea(section.polygon, [...inner]) <= 0) continue;
    const inside = orthoIntersectAll([section.polygon], [[...inner]]);
    const pts = inside.flat();
    const tl = topLeft([section.polygon]);
    rows.push({
      id: section.id,
      section,
      inside,
      area: totalArea(inside),
      width: Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)),
      depth: Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)),
      ...tl,
    });
  }
  return rows.sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
}

/**
 * The room's base height: the flat height that covers the largest area inside the room. A tie goes
 * to the lower height. A room with no flat section reports the default.
 */
export function roomBaseHeight(
  ceilings: Record<Id, CeilingSection>,
  inner: readonly { x: number; y: number }[],
): number {
  const byHeight = new Map<number, number>();
  for (const r of sectionsInRoom(ceilings, inner)) {
    if (r.section.shape.kind !== 'flat') continue;
    const h = r.section.shape.height;
    byHeight.set(h, (byHeight.get(h) ?? 0) + Math.abs(r.area));
  }
  let best = DEFAULT_CEILING_MM;
  let bestArea = 0;
  for (const [h, a] of byHeight) {
    if (a > bestArea || (a === bestArea && h < best)) {
      best = h;
      bestArea = a;
    }
  }
  return best;
}
