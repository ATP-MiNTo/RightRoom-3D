import type { Id } from '@rp/schema';
import { traceFaces, type HalfEdge } from './halfEdge';
import type { GraphIn } from './types';

export interface DetectedRoom {
  wallIds: Id[];
  nodeIds: Id[];
  edges: HalfEdge[];
  /** mm squared, centre-line polygon. */
  area: number;
  /** Sorted wall ids joined; stable for a given wall set. */
  key: string;
}

export function detectRooms(g: GraphIn): DetectedRoom[] {
  const rooms: DetectedRoom[] = [];
  for (const face of traceFaces(g)) {
    if (face.area <= 0) continue;
    const wallIds = [...new Set(face.edges.map((e) => e.wallId))];
    // A wall used twice by one face is a bridge between two cycles; the face is not a simple room.
    if (wallIds.length !== face.edges.length) continue;
    rooms.push({
      wallIds,
      nodeIds: face.edges.map((e) => e.from),
      edges: face.edges,
      area: face.area,
      key: [...wallIds].sort().join('|'),
    });
  }
  return rooms;
}

export interface RoomMatch {
  /** detected index -> existing room id, for rooms that keep their identity */
  matched: Map<number, Id>;
  created: number[];
  removed: Id[];
}

/**
 * Keeps room ids stable across edits: each detected face reuses the existing room with the
 * largest wall overlap (ties go to the lowest id), one room per face.
 */
export function matchRooms(
  detected: readonly DetectedRoom[],
  existing: readonly { id: Id; wallIds: readonly Id[] }[],
): RoomMatch {
  const pairs: { di: number; id: Id; overlap: number }[] = [];
  detected.forEach((d, di) => {
    const set = new Set(d.wallIds);
    for (const r of existing) {
      let overlap = 0;
      for (const w of r.wallIds) if (set.has(w)) overlap++;
      if (overlap > 0) pairs.push({ di, id: r.id, overlap });
    }
  });
  pairs.sort((p, q) => q.overlap - p.overlap || p.id.localeCompare(q.id) || p.di - q.di);
  const matched = new Map<number, Id>();
  const taken = new Set<Id>();
  for (const p of pairs) {
    if (matched.has(p.di) || taken.has(p.id)) continue;
    matched.set(p.di, p.id);
    taken.add(p.id);
  }
  const created = detected.map((_, i) => i).filter((i) => !matched.has(i));
  const removed = existing.map((r) => r.id).filter((id) => !taken.has(id));
  return { matched, created, removed };
}

export interface RoomSides {
  left: boolean;
  right: boolean;
}

/** For each wall, which of its faces look into a detected room. */
export function roomSidesByWall(g: GraphIn, rooms: readonly DetectedRoom[]): Map<Id, RoomSides> {
  const sides = new Map<Id, RoomSides>();
  for (const room of rooms) {
    for (const e of room.edges) {
      const entry = sides.get(e.wallId) ?? { left: false, right: false };
      // Faces are traced with the interior on the +n side of the travel direction.
      if (g.walls[e.wallId]!.a === e.from) entry.right = true;
      else entry.left = true;
      sides.set(e.wallId, entry);
    }
  }
  return sides;
}
