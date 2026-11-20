import {
  newId,
  type Id,
  type LightSource,
  type Project,
  type Room,
  type SceneObject,
} from '@rp/schema';
import { useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';

/**
 * Room design variants. Walls, openings and ceilings (with their materials) are shared by every
 * design of a room; objects, lamps and the floor and wall-face materials belong to one design
 * (`variantId` on objects and lamps, the `RoomVariant` record for materials). Only the room's
 * active design is shown, selectable and snapped to; compare mode adds one other design of a
 * room as a see-through ghost (session state in `uiStore.compare`, never saved).
 */

/** What a room-tagged entity carries. Objects and lamps with neither field stand outside every room. */
type Tagged = Pick<SceneObject, 'roomId' | 'variantId'> | Pick<LightSource, 'roomId' | 'variantId'>;

/** How an object or lamp is drawn: as itself, as a compare ghost, or not at all. */
export type EntityView = 'shown' | 'ghost' | 'off';

/**
 * True when the entity is in its room's active design, or belongs to no room or design. A room
 * that is missing (a dangling reference) does not hide anything.
 */
export function inActiveVariant(rooms: Readonly<Record<Id, Room>>, e: Tagged): boolean {
  if (e.roomId === undefined || e.variantId === undefined) return true;
  const room = rooms[e.roomId];
  return !room || room.activeVariantId === e.variantId;
}

/**
 * The key of the inactive design an entity belongs to (`<roomId>|<variantId>`), or null when it
 * is shown. A string, so a store selector built on it re-renders only when it really changes.
 */
export function hiddenVariantKey(rooms: Readonly<Record<Id, Room>>, e: Tagged | undefined) {
  if (!e || inActiveVariant(rooms, e)) return null;
  return `${e.roomId}|${e.variantId}`;
}

/** The view of an entity given its hidden-variant key and the compare choices (room to design). */
export function viewOfKey(key: string | null, compare: Readonly<Record<Id, Id>>): EntityView {
  if (key === null) return 'shown';
  const bar = key.indexOf('|');
  return compare[key.slice(0, bar)] === key.slice(bar + 1) ? 'ghost' : 'off';
}

/** The view of one entity: shown, a compare ghost, or off. */
export const viewOf = (
  rooms: Readonly<Record<Id, Room>>,
  compare: Readonly<Record<Id, Id>>,
  e: Tagged,
): EntityView => viewOfKey(hiddenVariantKey(rooms, e), compare);

/** Per-entity hooks: each subscribes to its own entity's room, design and compare state only. */
export function useObjectView(id: Id): EntityView {
  const key = useProjectStore((s) => hiddenVariantKey(s.project.rooms, s.project.objects[id]));
  return useUiStore((s) => viewOfKey(key, s.compare));
}

export function useLightView(id: Id): EntityView {
  const key = useProjectStore((s) => hiddenVariantKey(s.project.rooms, s.project.lights[id]));
  return useUiStore((s) => viewOfKey(key, s.compare));
}

/** "Design A", "Design B", ... "Design Z", "Design AA": the first name not used in the room. */
export function nextVariantName(taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let k = 0; ; k++) {
    let letters = '';
    for (let n = k + 1; n > 0; n = Math.floor((n - 1) / 26)) {
      letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    }
    const name = `Design ${letters}`;
    if (!used.has(name)) return name;
  }
}

const state = () => useProjectStore.getState();
const say = (m: string): false => {
  useUiStore.getState().setMessage(m);
  return false;
};

const namesOf = (p: Project, room: Room): string[] =>
  room.variantIds.flatMap((v) => (p.variants[v] ? [p.variants[v].name] : []));

/** Adds an empty design to a room (no objects, lamps or materials) and makes it active. */
export function addVariant(roomId: Id): Id | null {
  const p = state().project;
  const room = p.rooms[roomId];
  if (!room) {
    say('That room no longer exists');
    return null;
  }
  const id = newId();
  const name = nextVariantName(namesOf(p, room));
  state().commit(`Add ${name}`, (d) => {
    d.variants[id] = { id, roomId, name, faceMaterials: {} };
    d.rooms[roomId]!.variantIds.push(id);
    d.rooms[roomId]!.activeVariantId = id;
  });
  return id;
}

/**
 * Copies a design of a room, with its objects (fresh object and part ids, groups kept), lamps
 * (fresh ids) and floor and wall-face materials, as a new design that becomes active.
 */
export function duplicateVariant(roomId: Id, variantId: Id): Id | null {
  const p = state().project;
  const room = p.rooms[roomId];
  const src = p.variants[variantId];
  if (!room || !src || src.roomId !== roomId || !room.variantIds.includes(variantId)) {
    say('That design no longer exists');
    return null;
  }
  const id = newId();
  const name = nextVariantName(namesOf(p, room));
  const objects = Object.values(p.objects).filter(
    (o) => o.roomId === roomId && o.variantId === variantId,
  );
  const lights = Object.values(p.lights).filter(
    (l) => l.roomId === roomId && l.variantId === variantId,
  );
  const objectIds = new Map(objects.map((o) => [o.id, newId()]));
  state().commit(`Duplicate ${src.name}`, (d) => {
    d.variants[id] = {
      id,
      roomId,
      name,
      faceMaterials: { ...src.faceMaterials },
      ...(src.floorMaterialId !== undefined ? { floorMaterialId: src.floorMaterialId } : {}),
    };
    for (const o of objects) {
      const copyId = objectIds.get(o.id)!;
      const partIds: Id[] = [];
      for (const pid of o.partIds) {
        const part = p.parts[pid];
        if (!part) continue;
        const partId = newId();
        d.parts[partId] = { ...structuredClone(part), id: partId, objectId: copyId };
        partIds.push(partId);
      }
      const copy: SceneObject = { ...structuredClone(o), id: copyId, variantId: id, partIds };
      // a group or member outside this design (never the case for a consistent project) is dropped
      if (o.groupId !== undefined) {
        const g = objectIds.get(o.groupId);
        if (g) copy.groupId = g;
        else delete copy.groupId;
      }
      if (o.childObjectIds) {
        copy.childObjectIds = o.childObjectIds.flatMap((c) =>
          objectIds.has(c) ? [objectIds.get(c)!] : [],
        );
      }
      d.objects[copyId] = copy;
    }
    for (const l of lights) {
      const lid = newId();
      d.lights[lid] = { ...structuredClone(l), id: lid, variantId: id };
    }
    d.rooms[roomId]!.variantIds.push(id);
    d.rooms[roomId]!.activeVariantId = id;
  });
  return id;
}

/** Renames a design; refuses a blank name and a name another design of the room has. */
export function renameVariant(variantId: Id, name: string): boolean {
  const p = state().project;
  const v = p.variants[variantId];
  const room = v ? p.rooms[v.roomId] : undefined;
  if (!v || !room) return say('That design no longer exists');
  const next = name.trim();
  if (!next) return say('A design needs a name');
  if (next === v.name) return false;
  if (namesOf(p, room).includes(next)) return say(`This room already has a design "${next}"`);
  return state().commit('Rename design', (d) => void (d.variants[variantId]!.name = next));
}

/**
 * Deletes a design with its objects (and their parts) and lamps. A room keeps at least one
 * design; deleting the active one activates its neighbour (the one before it, else the next).
 */
export function deleteVariant(roomId: Id, variantId: Id): boolean {
  const p = state().project;
  const room = p.rooms[roomId];
  if (!room || !room.variantIds.includes(variantId)) return say('That design no longer exists');
  if (room.variantIds.length <= 1) return say('A room keeps at least one design');
  const at = room.variantIds.indexOf(variantId);
  const rest = room.variantIds.filter((v) => v !== variantId);
  const active =
    room.activeVariantId === variantId ? rest[Math.max(0, at - 1)]! : room.activeVariantId;
  const name = p.variants[variantId]?.name ?? 'design';
  return state().commit(`Delete ${name}`, (d) => {
    for (const o of Object.values(p.objects)) {
      if (o.roomId !== roomId || o.variantId !== variantId) continue;
      for (const pid of o.partIds) delete d.parts[pid];
      delete d.objects[o.id];
    }
    for (const l of Object.values(p.lights))
      if (l.roomId === roomId && l.variantId === variantId) delete d.lights[l.id];
    delete d.variants[variantId];
    d.rooms[roomId]!.variantIds = rest;
    d.rooms[roomId]!.activeVariantId = active;
  });
}

/** Makes a design the room's active one: the one drawn, edited and placed into. */
export function setActiveVariant(roomId: Id, variantId: Id): boolean {
  const p = state().project;
  const room = p.rooms[roomId];
  if (!room || !room.variantIds.includes(variantId) || !p.variants[variantId])
    return say('That design no longer exists');
  if (room.activeVariantId === variantId) return false;
  return state().commit(
    `Switch to ${p.variants[variantId].name}`,
    (d) => void (d.rooms[roomId]!.activeVariantId = variantId),
  );
}

/**
 * Compares the same-named design in every room that has one besides its active design (for
 * example "Design B" everywhere). Rooms without one stop comparing. Returns how many rooms compare.
 */
export function compareAllRooms(name: string): number {
  const p = state().project;
  const next: Record<Id, Id> = {};
  for (const room of Object.values(p.rooms)) {
    const v = room.variantIds.find(
      (vid) => vid !== room.activeVariantId && p.variants[vid]?.name === name,
    );
    if (v) next[room.id] = v;
  }
  useUiStore.getState().setCompareMap(next);
  return Object.keys(next).length;
}

/**
 * Drops from the selection the objects and lamps that are no longer in their room's active design
 * (a design switch, its undo or a delete) or no longer exist, and compare choices that point at a design that is now
 * active or gone. Runs only when rooms or variants changed.
 */
export function pruneForVariants(p: Project): void {
  const ui = useUiStore.getState();
  const sel = ui.selection;
  if (sel.kind === 'object' || sel.kind === 'light') {
    const table = sel.kind === 'object' ? p.objects : p.lights;
    const keep = sel.ids.filter((id) => {
      const e = table[id];
      return !!e && inActiveVariant(p.rooms, e);
    });
    if (keep.length !== sel.ids.length) {
      if (keep.length === 0) ui.clearSelection();
      else ui.selectMany(sel.kind, keep);
    }
  }
  const compare = ui.compare;
  let changed = false;
  const next: Record<Id, Id> = {};
  for (const [roomId, vid] of Object.entries(compare)) {
    const room = p.rooms[roomId];
    if (room && room.activeVariantId !== vid && room.variantIds.includes(vid)) next[roomId] = vid;
    else changed = true;
  }
  if (changed) ui.setCompareMap(next);
}

let guardStop: (() => void) | null = null;

/** Keeps the selection and the compare choices in line with the active designs. Idempotent. */
export function startVariantGuard(): () => void {
  if (guardStop) return guardStop;
  const unsub = useProjectStore.subscribe((s, prev) => {
    if (s.project.rooms === prev.project.rooms && s.project.variants === prev.project.variants)
      return;
    pruneForVariants(s.project);
  });
  guardStop = () => {
    unsub();
    guardStop = null;
  };
  return guardStop;
}
