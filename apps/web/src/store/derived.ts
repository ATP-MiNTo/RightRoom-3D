import {
  buildWallSnapIndex,
  detectRooms,
  innerRoom,
  roomSidesByWall,
  topologyOf,
  wallFootprint,
  type InnerEdge,
  type RoomSides,
  type WallSnapIndex,
} from '@rp/geometry';
import type { Id, Project, Vec2 } from '@rp/schema';
import type { DirtySet } from './dirty';
import { graphOf } from './graph';

export interface RoomDerived {
  inner: Vec2[];
  edges: InnerEdge[];
  area: number;
}

/** Plan-space data computed from the project; never persisted. */
export interface Derived {
  footprints: Record<Id, Vec2[]>;
  rooms: Record<Id, RoomDerived>;
  roomSides: Map<Id, RoomSides>;
  /** Wall-drawing snap lookups; rebuilt only when nodes or walls change. */
  wallSnap: WallSnapIndex;
}

export const emptyDerived = (): Derived => ({
  footprints: {},
  rooms: {},
  roomSides: new Map(),
  wallSnap: buildWallSnapIndex({ nodes: {}, walls: {} }),
});

const keyOf = (wallIds: readonly Id[]): string => [...wallIds].sort().join('|');

/** Footprints are rebuilt only for dirty walls; rooms and trim sides whenever the level changed. */
export function derive(p: Project, prev: Derived, dirty: DirtySet): Derived {
  const g = graphOf(p);
  const footprints: Record<Id, Vec2[]> = dirty.all ? {} : { ...prev.footprints };
  for (const id of dirty.removedWalls) delete footprints[id];
  const topo = topologyOf(g);
  const ids = dirty.all ? Object.keys(g.walls) : [...dirty.walls];
  for (const id of ids) if (g.walls[id]) footprints[id] = wallFootprint(g, topo, id);

  const wallSnap = prev.wallSnap.graph === g ? prev.wallSnap : buildWallSnapIndex(g);

  if (!dirty.level && !dirty.all) return { ...prev, footprints, wallSnap };
  const detected = detectRooms(g);
  const byKey = new Map(detected.map((d) => [d.key, d]));
  const rooms: Record<Id, RoomDerived> = {};
  for (const room of Object.values(p.rooms)) {
    const d = byKey.get(keyOf(room.wallIds));
    if (!d) continue;
    const inner = innerRoom(g, d);
    rooms[room.id] = { inner: inner.polygon, edges: inner.edges, area: d.area };
  }
  return { footprints, rooms, roomSides: roomSidesByWall(g, detected), wallSnap };
}
