import {
  buildWallSnapIndex,
  detectRooms,
  innerRoom,
  faceRoomsByWall,
  roomSidesOf,
  topologyOf,
  wallFootprint,
  type FaceRooms,
  type GraphIn,
  type InnerEdge,
  type RoomSides,
  type WallSnapIndex,
  updateWallSnapIndex,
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
  /** Which project room looks into each face of a wall. */
  faceRooms: Map<Id, FaceRooms>;
  /** The boolean view of `faceRooms`. */
  roomSides: Map<Id, RoomSides>;
  /** Wall-drawing snap lookups; updated only for the nodes and walls that changed. */
  wallSnap: WallSnapIndex;
}

export const emptyDerived = (): Derived => ({
  footprints: {},
  rooms: {},
  faceRooms: new Map(),
  roomSides: new Map(),
  wallSnap: buildWallSnapIndex({ nodes: {}, walls: {} }),
});

const keyOf = (wallIds: readonly Id[]): string => [...wallIds].sort().join('|');

/**
 * The same graph keeps the index; a load builds it fresh; otherwise only the changed nodes and
 * walls are updated, in place. Nothing reads a previous index once `derived` is replaced: history
 * stores patches, the worker gets a plain scene slice, and the tool reads it per event.
 */
function snapIndexFor(g: GraphIn, prev: WallSnapIndex, dirty: DirtySet): WallSnapIndex {
  if (prev.graph === g) return prev;
  if (dirty.all) return buildWallSnapIndex(g);
  return updateWallSnapIndex(prev, g, {
    nodes: dirty.nodes,
    walls: [...dirty.walls, ...dirty.removedWalls],
  });
}

/** Footprints are rebuilt only for dirty walls; rooms and trim sides whenever the level changed. */
export function derive(p: Project, prev: Derived, dirty: DirtySet): Derived {
  const g = graphOf(p);
  const footprints: Record<Id, Vec2[]> = dirty.all ? {} : { ...prev.footprints };
  for (const id of dirty.removedWalls) delete footprints[id];
  const topo = topologyOf(g);
  const ids = dirty.all ? Object.keys(g.walls) : [...dirty.walls];
  for (const id of ids) if (g.walls[id]) footprints[id] = wallFootprint(g, topo, id);

  const wallSnap = snapIndexFor(g, prev.wallSnap, dirty);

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
  const idByKey = new Map(Object.values(p.rooms).map((r) => [keyOf(r.wallIds), r.id]));
  const faceRooms = faceRoomsByWall(g, detected, (d) => idByKey.get(d.key) ?? d.key);
  return { footprints, rooms, faceRooms, roomSides: roomSidesOf(faceRooms), wallSnap };
}
