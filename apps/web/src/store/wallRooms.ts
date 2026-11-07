import type { Id, Project } from '@rp/schema';
import type { Derived } from './derived';

/** Names of the rooms on a wall's left and right faces; null where the face looks outside. */
export function roomNamesOnFaces(
  p: Project,
  derived: Derived,
  wallId: Id,
): [left: string | null, right: string | null] {
  const wall = p.walls[wallId];
  const out: [string | null, string | null] = [null, null];
  if (!wall) return out;
  const a = p.nodes[wall.startNodeId]?.pos;
  const b = p.nodes[wall.endNodeId]?.pos;
  if (!a || !b) return out;
  for (const room of Object.values(p.rooms)) {
    if (!room.wallIds.includes(wallId)) continue;
    const e = derived.rooms[room.id]?.edges.find((x) => x.wallId === wallId);
    if (!e) continue;
    // Rooms are traced with the interior on the right of a start -> end wall.
    const same = (e.to.x - e.from.x) * (b.x - a.x) + (e.to.y - e.from.y) * (b.y - a.y) > 0;
    out[same ? 1 : 0] = room.name;
  }
  return out;
}
