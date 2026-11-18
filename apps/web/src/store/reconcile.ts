import {
  DEFAULT_CEILING_MM,
  coverageGaps,
  detectRooms,
  innerRoom,
  matchRooms,
  orthoIntersectAll,
  type DetectedRoom,
} from '@rp/geometry';
import { newId, parseFaceKey, type Id, type Project, type Room, type Vec2 } from '@rp/schema';
import { current, type Draft } from 'immer';
import { graphOf } from './graph';

export interface RoomLoss {
  roomId: Id;
  name: string;
  objectCount: number;
}

/** Rooms that would disappear if the wall graph of `p` were reconciled; used to ask first. */
export function roomsAtRisk(p: Project): RoomLoss[] {
  const detected = detectRooms(graphOf(p));
  const { removed } = matchRooms(detected, Object.values(p.rooms));
  const counts = new Map<Id, number>();
  for (const o of Object.values(p.objects)) {
    if (o.roomId) counts.set(o.roomId, (counts.get(o.roomId) ?? 0) + 1);
  }
  return removed
    .map((id) => ({ roomId: id, name: p.rooms[id]!.name, objectCount: counts.get(id) ?? 0 }))
    .filter((r) => r.objectCount > 0);
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

function nextRoomName(rooms: Record<Id, Room>): string {
  let max = 0;
  for (const r of Object.values(rooms)) {
    const m = /^Room (\d+)$/.exec(r.name);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `Room ${max + 1}`;
}

function removeRoom(draft: Draft<Project>, roomId: Id): void {
  const room = draft.rooms[roomId];
  if (!room) return;
  for (const vid of room.variantIds) delete draft.variants[vid];
  for (const o of Object.values(draft.objects)) {
    // objects with no room stand outside every room and are never removed with one
    if (o.roomId === undefined || o.roomId !== roomId) continue;
    for (const pid of o.partIds) delete draft.parts[pid];
    delete draft.objects[o.id];
  }
  for (const l of Object.values(draft.lights)) if (l.roomId === roomId) delete draft.lights[l.id];
  delete draft.rooms[roomId];
}

/** Drops face materials of walls that no longer bound the room. */
function pruneFaceMaterials(draft: Draft<Project>, room: Draft<Room>): void {
  for (const vid of room.variantIds) {
    const variant = draft.variants[vid];
    if (!variant) continue;
    for (const key of Object.keys(variant.faceMaterials)) {
      const face = parseFaceKey(key);
      if (!face || !room.wallIds.includes(face.wallId)) delete variant.faceMaterials[key];
    }
  }
}

/**
 * Brings rooms and ceiling sections in line with the wall graph: stable room ids, a default
 * variant for new rooms, sections clipped to the rooms, and a 2700 mm section over any gap.
 */
export function reconcile(draft: Draft<Project>): void {
  const p = current<Project>(draft);
  const g = graphOf(p);
  const detected = detectRooms(g);
  const { matched, created, removed } = matchRooms(detected, Object.values(p.rooms));
  const levelId = Object.keys(p.levels)[0]!;

  for (const id of removed) removeRoom(draft, id);
  const roomPolys: Vec2[][] = [];
  const bind = (d: DetectedRoom) => roomPolys.push(innerRoom(g, d).polygon);

  detected.forEach((d, i) => {
    bind(d);
    const roomId = matched.get(i);
    if (roomId && !sameList(draft.rooms[roomId]!.wallIds, d.wallIds)) {
      draft.rooms[roomId]!.wallIds = d.wallIds;
      pruneFaceMaterials(draft, draft.rooms[roomId]!);
    }
  });
  for (const i of created) {
    const d = detected[i]!;
    const roomId = newId();
    const variantId = newId();
    draft.variants[variantId] = { id: variantId, roomId, name: 'Design A', faceMaterials: {} };
    draft.rooms[roomId] = {
      id: roomId,
      levelId,
      name: nextRoomName(draft.rooms),
      wallIds: d.wallIds,
      variantIds: [variantId],
      activeVariantId: variantId,
    };
  }

  // Sections must lie inside rooms and cover them completely.
  const sections = Object.values(current(draft.ceilings));
  for (const s of sections) {
    if (s.shape.kind !== 'flat') continue;
    const clipped = orthoIntersectAll([s.polygon], roomPolys);
    const unchanged =
      clipped.length === 1 &&
      clipped[0]!.length === s.polygon.length &&
      clipped[0]!.every((pt) => s.polygon.some((q) => q.x === pt.x && q.y === pt.y));
    if (unchanged) continue;
    if (clipped.length === 0) {
      delete draft.ceilings[s.id];
      continue;
    }
    draft.ceilings[s.id]!.polygon = clipped[0]!;
    for (const extra of clipped.slice(1)) {
      const id = newId();
      draft.ceilings[id] = {
        id,
        levelId,
        polygon: extra,
        shape: { kind: 'flat', height: s.shape.height },
        ...(s.materialId ? { materialId: s.materialId } : {}),
      };
    }
  }
  const remaining = Object.values(current(draft.ceilings)).map((s) => s.polygon);
  for (const gap of coverageGaps(roomPolys, remaining)) {
    const id = newId();
    draft.ceilings[id] = {
      id,
      levelId,
      polygon: gap,
      shape: { kind: 'flat', height: DEFAULT_CEILING_MM },
    };
  }
}
