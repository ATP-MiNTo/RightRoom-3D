import { flattenGroup, resolveResize, type PartIn } from '@rp/geometry';
import {
  newId,
  type Id,
  type LibraryItem,
  type Part,
  type PartTemplate,
  type Project,
  type SceneObject,
  type Size,
  type Vec3,
} from '@rp/schema';
import { formatLength, roundMm } from '@rp/units';
import type { Draft } from 'immer';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { fitShape, objectSize, partBox, unionBox, withLArm, type LArm } from './partBox';
import { instantiatePreset, newObjectFrom, type Placement, type PresetId } from './presets';
import { canGroup, expandToLeaves } from './selection';
import { alignAxis, extentOf, isLeaning, rotateAbout } from './transform';

const state = () => useProjectStore.getState();
const say = (m: string): false => {
  useUiStore.getState().setMessage(m);
  return false;
};

export const partsOf = (p: Project, objectId: Id): Part[] =>
  (p.objects[objectId]?.partIds ?? []).map((id) => p.parts[id]).filter((x): x is Part => !!x);

export const sizeOfObject = (p: Project, objectId: Id): Size => objectSize(partsOf(p, objectId));

/** The room whose inner polygon holds the plan point, or null when the point is outside every room. */
export function roomAt(
  p: Project,
  derived: ReturnType<typeof state>['derived'],
  x: number,
  z: number,
): { roomId: Id; variantId: Id } | null {
  const inside = (poly: { x: number; y: number }[]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i]!;
      const b = poly[j]!;
      if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) hit = !hit;
    }
    return hit;
  };
  const found = Object.values(p.rooms).find(
    (r) => derived.rooms[r.id] && inside(derived.rooms[r.id]!.inner),
  );
  return found ? { roomId: found.id, variantId: found.activeVariantId } : null;
}

/** Placing needs at least one room; a point outside every room is fine and leaves the object roomless. */
export const hasRooms = (p: Project): boolean => Object.keys(p.rooms).length > 0;

function insertObject(draft: Draft<Project>, object: SceneObject, parts: Part[]): void {
  draft.objects[object.id] = object;
  for (const part of parts) draft.parts[part.id] = part;
}

export function addPreset(preset: PresetId, x: number, z: number, y = 0): Id | null {
  const s = state();
  if (!hasRooms(s.project)) {
    say('Draw a room first, then add objects to it');
    return null;
  }
  const room = roomAt(s.project, s.derived, x, z);
  const at: Placement = { ...room, position: { x: roundMm(x), y, z: roundMm(z) } };
  const { object, parts } = instantiatePreset(preset, at);
  if (preset === 'beam') object.position.y = Math.max(0, 2700 - 200);
  s.commit(`Add ${object.name.toLowerCase()}`, (d) => insertObject(d, object, parts));
  return object.id;
}

/** Writes new part boxes back as shapes and centre positions, rounded to whole mm. */
function writeBoxes(
  draft: Draft<Project>,
  parts: Record<
    Id,
    {
      x: { min: number; max: number };
      y: { min: number; max: number };
      z: { min: number; max: number };
    }
  >,
): void {
  for (const [id, b] of Object.entries(parts)) {
    const part = draft.parts[id];
    if (!part) continue;
    const ext: Vec3 = {
      x: roundMm(b.x.max) - roundMm(b.x.min),
      y: roundMm(b.y.max) - roundMm(b.y.min),
      z: roundMm(b.z.max) - roundMm(b.z.min),
    };
    part.shape = fitShape(part.shape, ext);
    part.position = {
      x: roundMm((b.x.min + b.x.max) / 2),
      y: roundMm((b.y.min + b.y.max) / 2),
      z: roundMm((b.z.min + b.z.max) / 2),
    };
  }
}

/** Applies each part's resize rules for a new W x D x H and updates the parts in one commit. */
export function resizeObject(objectId: Id, next: Size): boolean {
  const s = state();
  const obj = s.project.objects[objectId];
  if (!obj) return false;
  if (obj.locked) return say('This object is locked');
  const parts = partsOf(s.project, objectId);
  const old = objectSize(parts);
  if (old.w === next.w && old.d === next.d && old.h === next.h) return false;
  if (next.w < 10 || next.d < 10 || next.h < 10)
    return say('Objects must be at least 1 cm in every direction');
  const input: PartIn[] = parts.map((p) => ({
    id: p.id,
    box: partBox(p),
    resize: p.resize,
    ...(p.splitGroup ? { splitGroup: p.splitGroup } : {}),
  }));
  const result = resolveResize(input, old, next);
  if (result.warnings.length) useUiStore.getState().setMessage(result.warnings[0]!);
  return s.commit('Resize object', (d) => writeBoxes(d, result.parts));
}

/** Applies a patch; keys set to undefined are deleted so no undefined reaches the store. */
function assign<T extends object>(target: Draft<T>, patch: Partial<T>): void {
  const t = target as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete t[k];
    else t[k] = v;
  }
}

export function updateObject(
  id: Id,
  patch: Partial<Omit<SceneObject, 'id'>>,
  label = 'Edit object',
): boolean {
  const obj = state().project.objects[id];
  if (!obj) return false;
  if (obj.locked && ('position' in patch || 'rotation' in patch))
    return say('This object is locked');
  return state().commit(label, (d) => assign<SceneObject>(d.objects[id]!, patch));
}

export function updatePart(id: Id, patch: Partial<Omit<Part, 'id' | 'objectId'>>): boolean {
  const part = state().project.parts[id];
  if (!part) return false;
  const obj = state().project.objects[part.objectId];
  if (obj?.locked) return say('This object is locked');
  return state().commit('Edit part', (d) => assign<Part>(d.parts[id]!, patch));
}

/** Sets the thickness of one arm of an L-shape part. */
export function setLArm(id: Id, arm: LArm, mm: number): boolean {
  const part = state().project.parts[id];
  if (!part || part.shape.kind !== 'lshape') return false;
  const shape = withLArm(part.shape, arm, mm);
  if (!shape) {
    const limit = arm === 'vertical' ? part.shape.size.x : part.shape.size.z;
    return say(
      `The ${arm === 'vertical' ? 'vertical arm width' : 'horizontal arm depth'} must be at least 1 mm and less than ${formatLength(limit)}`,
    );
  }
  return updatePart(id, { shape });
}

function deleteLeaf(draft: Draft<Project>, id: Id): void {
  const o = draft.objects[id];
  if (!o) return;
  for (const pid of o.partIds) delete draft.parts[pid];
  if (o.groupId) {
    const g = draft.objects[o.groupId];
    if (g?.childObjectIds) g.childObjectIds = g.childObjectIds.filter((c) => c !== id);
  }
  delete draft.objects[id];
}

export function deleteObjects(ids: readonly Id[]): boolean {
  const p = state().project;
  // a group deletes only its unlocked members; it dissolves below if fewer than two remain
  const doomed = new Set<Id>();
  for (const id of ids) {
    const o = p.objects[id];
    if (!o || o.locked) continue;
    for (const leaf of o.childObjectIds ?? [id]) {
      if (!p.objects[leaf]?.locked) doomed.add(leaf);
    }
  }
  if (doomed.size === 0) return say('Nothing to delete: locked objects stay');
  return state().commit('Delete objects', (d) => {
    for (const id of doomed) deleteLeaf(d, id);
    // groups left with fewer than two members dissolve
    for (const g of Object.values(d.objects)) {
      if (g.childObjectIds && g.childObjectIds.length < 2) dissolve(d, g.id);
    }
  });
}

function dissolve(draft: Draft<Project>, groupId: Id): void {
  const g = draft.objects[groupId];
  if (!g) return;
  for (const c of g.childObjectIds ?? []) {
    const child = draft.objects[c];
    if (child) delete child.groupId;
  }
  delete draft.objects[groupId];
}

/**
 * After objects moved: each moved leaf joins the room it now stands in, and every group that
 * lost or gained a member re-centres on its members and takes the room under that centre.
 * An object standing outside every room drops its room and variant.
 */
function reassignRooms(draft: Draft<Project>, moved: Iterable<Id>): void {
  const s = state();
  const groups = new Set<Id>();
  for (const id of moved) {
    const o = draft.objects[id];
    if (!o) continue;
    if (o.childObjectIds) groups.add(id);
    else {
      if (o.groupId) groups.add(o.groupId);
      setRoom(o, roomAt(s.project, s.derived, o.position.x, o.position.z));
    }
  }
  for (const gid of groups) {
    const g = draft.objects[gid];
    const members = (g?.childObjectIds ?? []).flatMap((c) =>
      draft.objects[c] ? [draft.objects[c]] : [],
    );
    if (!g || members.length === 0) continue;
    const xs = members.map((m) => m.position.x);
    const zs = members.map((m) => m.position.z);
    g.position.x = roundMm((Math.min(...xs) + Math.max(...xs)) / 2);
    g.position.z = roundMm((Math.min(...zs) + Math.max(...zs)) / 2);
    setRoom(g, roomAt(s.project, s.derived, g.position.x, g.position.z));
  }
}

/** Sets or deletes the room fields; an optional field is never left as undefined. */
function setRoom(o: Draft<SceneObject>, room: { roomId: Id; variantId: Id } | null): void {
  if (room) {
    o.roomId = room.roomId;
    o.variantId = room.variantId;
  } else {
    delete o.roomId;
    delete o.variantId;
  }
}

/** Moves objects (and group members) by a plan delta in one history entry. */
export function moveObjects(
  ids: readonly Id[],
  delta: { x: number; z: number },
  label = 'Move objects',
): boolean {
  const p = state().project;
  const leaves = expandToLeaves(p.objects, ids).filter((id) => !p.objects[id]?.locked);
  if (leaves.length === 0) return say('Locked objects cannot be moved');
  return state().commit(label, (d) => {
    for (const id of leaves) {
      const o = d.objects[id]!;
      o.position.x += delta.x;
      o.position.z += delta.z;
    }
    reassignRooms(d, leaves);
  });
}

/** Sets absolute positions for objects, as produced by a snapped drag. A group's members move with it, in x, z and height. */
export function placeObjects(positions: Record<Id, Vec3>, label = 'Move objects'): boolean {
  const s = state();
  const p = s.project;
  return s.commit(label, (d) => {
    for (const [id, pos] of Object.entries(positions)) {
      const o = d.objects[id];
      if (!o || p.objects[id]?.locked) continue;
      const dx = pos.x - o.position.x;
      const dy = roundMm(pos.y) - o.position.y;
      const dz = pos.z - o.position.z;
      o.position = { x: roundMm(pos.x), y: roundMm(pos.y), z: roundMm(pos.z) };
      if (o.childObjectIds) {
        for (const c of o.childObjectIds) {
          const child = d.objects[c];
          if (child) {
            child.position.x += dx;
            child.position.y += dy;
            child.position.z += dz;
          }
        }
      }
    }
    reassignRooms(
      d,
      Object.keys(positions).flatMap((id) => {
        const o = d.objects[id];
        return o?.childObjectIds ? [id, ...o.childObjectIds] : [id];
      }),
    );
  });
}

export function rotateObjects(ids: readonly Id[], deg: number): boolean {
  const p = state().project;
  const leaves = expandToLeaves(p.objects, ids).filter((id) => !p.objects[id]?.locked);
  if (leaves.length === 0) return say('Locked objects cannot be rotated');
  const centre = {
    x: leaves.reduce((s, id) => s + p.objects[id]!.position.x, 0) / leaves.length,
    z: leaves.reduce((s, id) => s + p.objects[id]!.position.z, 0) / leaves.length,
  };
  return state().commit('Rotate objects', (d) => {
    for (const id of leaves) {
      const o = d.objects[id]!;
      if (leaves.length > 1) {
        const np = rotateAbout(o.position, centre, deg);
        o.position.x = np.x;
        o.position.z = np.z;
      }
      o.rotation.y = (((o.rotation.y + deg) % 360) + 360) % 360;
    }
  });
}

/* ---- Lean and elevation ----------------------------------------------------------------- */

export const MAX_LEAN = 90;
const MAX_ELEVATION = 10000;
const LEAN_LABEL = { x: 'Tilt', z: 'Pivot' } as const;

/** Lowest point of an object above the floor, in mm, counting its tilt and pivot. */
export function lowestPoint(p: Project, id: Id): number {
  const o = p.objects[id];
  if (!o) return 0;
  return o.position.y + extentOf(sizeOfObject(p, id), o.rotation).lo;
}

/** Tilt (`x`, front to back) or pivot (`z`, side to side) in degrees, within a quarter turn either way. */
export function setLean(id: Id, axis: 'x' | 'z', deg: number): boolean {
  const o = state().project.objects[id];
  if (!o || o.childObjectIds) return false;
  const name = LEAN_LABEL[axis];
  if (!Number.isFinite(deg) || Math.abs(deg) > MAX_LEAN)
    return say(`${name} must be between -${MAX_LEAN} and ${MAX_LEAN} degrees`);
  if (o.locked) return say('This object is locked');
  const next = Math.round(deg * 1000) / 1000;
  if (o.rotation[axis] === next) return false;
  return state().commit(`${name} object`, (d) => {
    d.objects[id]!.rotation[axis] = next;
  });
}

/**
 * Height of the origin above the floor. An upright object stays on or above the floor; one that
 * leans may be lowered further, because its origin is not its lowest point. A group moves all
 * its members by the same amount.
 */
export function setElevation(id: Id, mm: number): boolean {
  const p = state().project;
  const o = p.objects[id];
  if (!o) return false;
  if (!Number.isFinite(mm) || !Number.isInteger(mm))
    return say('Elevation must be a whole number of millimetres');
  if (o.locked) return say('This object is locked');
  if (mm > MAX_ELEVATION) return say(`Elevation must be at most ${formatLength(MAX_ELEVATION)}`);
  const floor = (leaf: SceneObject) => (isLeaning(leaf.rotation) ? -MAX_ELEVATION : 0);
  const leaves = (o.childObjectIds ?? []).flatMap((c) => (p.objects[c] ? [p.objects[c]] : []));
  const dy = mm - o.position.y;
  const targets = o.childObjectIds ? leaves.map((m) => m.position.y + dy) : [mm];
  const owners = o.childObjectIds ? leaves : [o];
  if (targets.some((y, i) => y < floor(owners[i]!)))
    return say(
      o.childObjectIds
        ? 'That would put part of the group below the floor'
        : 'Elevation cannot be below the floor',
    );
  if (dy === 0) return false;
  const position = { ...o.position, y: mm };
  return placeObjects({ [id]: position }, 'Set elevation');
}

/** Lifts the object so its lowest point, counting tilt and pivot, sits on the floor. One commit. */
export function restOnFloor(id: Id): boolean {
  const p = state().project;
  const o = p.objects[id];
  if (!o || o.childObjectIds) return false;
  if (o.locked) return say('This object is locked');
  const y = roundMm(o.position.y - lowestPoint(p, id));
  if (y === o.position.y) return false;
  return state().commit('Rest on floor', (d) => {
    d.objects[id]!.position.y = y;
  });
}

export function alignObjects(
  ids: readonly Id[],
  axis: 'x' | 'z',
  mode: 'min' | 'center' | 'max',
): boolean {
  const p = state().project;
  const leaves = expandToLeaves(p.objects, ids).filter((id) => !p.objects[id]?.locked);
  if (leaves.length < 2) return say('Select at least two objects to align');
  const boxes = leaves.map((id) => {
    const o = p.objects[id]!;
    const u = unionBox(partsOf(p, id))!;
    const size = axis === 'x' ? u.x.max - u.x.min : u.z.max - u.z.min;
    const c = axis === 'x' ? o.position.x : o.position.z;
    return { id, min: c - size / 2, max: c + size / 2 };
  });
  const deltas = alignAxis(boxes, mode);
  return state().commit('Align objects', (d) => {
    for (const id of leaves) {
      const o = d.objects[id]!;
      if (axis === 'x') o.position.x += deltas[id] ?? 0;
      else o.position.z += deltas[id] ?? 0;
    }
  });
}

export function mirrorObject(id: Id): boolean {
  const o = state().project.objects[id];
  if (!o || o.childObjectIds) return say('Select a single object to mirror it');
  if (o.locked) return say('This object is locked');
  return state().commit('Mirror object', (d) => {
    const obj = d.objects[id]!;
    if (obj.mirrorX) delete obj.mirrorX;
    else obj.mirrorX = true;
  });
}

const OFFSET = 100;

/** Copies objects and parts with fresh ids, shifted 100 mm along x. Returns the new top-level ids. */
export function duplicateObjects(ids: readonly Id[]): Id[] {
  const p = state().project;
  const created: Id[] = [];
  state().commit('Duplicate objects', (d) => {
    const clone = (src: SceneObject, groupId?: Id): Id => {
      const newObjId = newId();
      const parts = partsOf(p, src.id).map((part) => ({
        ...structuredClone(part),
        id: newId(),
        objectId: newObjId,
      }));
      const copy: SceneObject = {
        ...structuredClone(src),
        id: newObjId,
        position: { ...src.position, x: src.position.x + OFFSET },
        partIds: parts.map((x) => x.id),
        locked: false,
      };
      delete copy.childObjectIds;
      delete copy.groupId;
      if (groupId) copy.groupId = groupId;
      insertObject(d, copy, parts);
      return newObjId;
    };
    for (const id of ids) {
      const src = p.objects[id];
      if (!src) continue;
      if (src.childObjectIds) {
        const gid = newId();
        const members = src.childObjectIds.flatMap((c) =>
          p.objects[c] ? [clone(p.objects[c], gid)] : [],
        );
        d.objects[gid] = {
          ...structuredClone(src),
          id: gid,
          position: { ...src.position, x: src.position.x + OFFSET },
          childObjectIds: members,
        };
        created.push(gid);
      } else created.push(clone(src));
    }
  });
  return created;
}

export function groupObjects(ids: readonly Id[]): Id | null {
  const p = state().project;
  const check = canGroup(p.objects, ids);
  if (!check.ok) {
    say(check.reason);
    return null;
  }
  const members = ids.map((id) => p.objects[id]!);
  const gid = newId();
  const xs = members.map((m) => m.position.x);
  const zs = members.map((m) => m.position.z);
  state().commit('Group objects', (d) => {
    d.objects[gid] = {
      id: gid,
      name: 'Group',
      ...(members[0]!.roomId !== undefined ? { roomId: members[0]!.roomId } : {}),
      ...(members[0]!.variantId !== undefined ? { variantId: members[0]!.variantId } : {}),
      kind: 'furniture',
      position: {
        x: roundMm((Math.min(...xs) + Math.max(...xs)) / 2),
        y: 0,
        z: roundMm((Math.min(...zs) + Math.max(...zs)) / 2),
      },
      rotation: { x: 0, y: 0, z: 0 },
      partIds: [],
      childObjectIds: [...ids],
      includeInPlanExport: true,
      locked: false,
      hidden: false,
    };
    for (const id of ids) d.objects[id]!.groupId = gid;
  });
  return gid;
}

export function ungroupObjects(ids: readonly Id[]): boolean {
  const p = state().project;
  const groups = ids.filter((id) => p.objects[id]?.childObjectIds);
  if (groups.length === 0) return say('Select a group to ungroup it');
  return state().commit('Ungroup objects', (d) => {
    for (const id of groups) dissolve(d, id);
  });
}

/* ---- Library ---------------------------------------------------------------------------- */

const TEMPLATE_KEYS = [
  'name',
  'shape',
  'position',
  'rotation',
  'materialId',
  'resize',
  'splitGroup',
] as const;

/** Parts of an object as library templates: positions are already object-relative. */
export function libraryPartsOf(p: Project, objectId: Id): PartTemplate[] {
  return partsOf(p, objectId).map(({ id: _id, objectId: _objectId, ...tpl }) =>
    structuredClone(tpl),
  );
}

export function makeLibraryItem(
  p: Project,
  objectId: Id,
  meta: { name: string; category: string; tags: string[] },
  existingId?: Id,
): LibraryItem | null {
  const o = p.objects[objectId];
  if (!o || o.childObjectIds) return null;
  return {
    id: existingId ?? newId(),
    name: meta.name,
    category: meta.category,
    tags: meta.tags,
    createdAt: new Date().toISOString(),
    dims: sizeOfObject(p, objectId),
    parts: libraryPartsOf(p, objectId),
    ...(o.mirrorX ? { mirrorX: true } : {}),
  };
}

/**
 * A group saved as one library item: every member's parts baked into one part list in
 * group-local space (see `flattenGroup`), so a placed copy is a plain object that matches the
 * group. Returns the refusal message when a member cannot be baked exactly.
 */
export function makeGroupLibraryItem(
  p: Project,
  groupId: Id,
  meta: { name: string; category: string; tags: string[] },
): LibraryItem | string {
  const g = p.objects[groupId];
  if (!g?.childObjectIds) return 'Select a group to save it as one item';
  const members = g.childObjectIds.flatMap((id) => {
    const m = p.objects[id];
    return m
      ? [
          {
            name: m.name,
            position: m.position,
            rotation: m.rotation,
            ...(m.mirrorX ? { mirrorX: true } : {}),
            parts: libraryPartsOf(p, id),
          },
        ]
      : [];
  });
  const flat = flattenGroup(members, g.position);
  if (!flat.ok) return flat.error;
  return {
    id: newId(),
    name: meta.name,
    category: meta.category,
    tags: meta.tags,
    createdAt: new Date().toISOString(),
    dims: objectSize(flat.parts),
    parts: flat.parts,
  };
}

/** Parts only: mirroring is a per-copy setting that library updates never touch. */
const signature = (parts: readonly PartTemplate[]): string =>
  JSON.stringify(parts.map((part) => TEMPLATE_KEYS.map((k) => part[k] ?? null)));

/** Places a copy of a library item; linked copies follow later edits to the item. */
export function placeLibraryItem(
  item: LibraryItem,
  x: number,
  z: number,
  mode: 'linked' | 'detached',
): Id | null {
  const s = state();
  if (!hasRooms(s.project)) {
    say('Draw a room first, then add objects to it');
    return null;
  }
  const room = roomAt(s.project, s.derived, x, z);
  const { object, parts } = newObjectFrom(item.name, 'furniture', item.parts, {
    ...room,
    position: { x: roundMm(x), y: 0, z: roundMm(z) },
  });
  object.libraryItemId = item.id;
  object.linkMode = mode;
  if (item.mirrorX) object.mirrorX = true;
  s.commit(`Place ${item.name}`, (d) => insertObject(d, object, parts));
  return object.id;
}

/** Replaces the parts of one linked copy with the item's templates, reusing part ids by index. */
function rewriteFromItem(d: Draft<Project>, objectId: Id, item: LibraryItem): void {
  const obj = d.objects[objectId]!;
  const old = obj.partIds;
  const next = item.parts.map((tpl, i) => {
    const id = old[i] ?? newId();
    return { ...structuredClone(tpl), id, objectId };
  });
  for (const id of old.slice(item.parts.length)) delete d.parts[id];
  for (const part of next) d.parts[part.id] = part;
  obj.partIds = next.map((x) => x.id);
}

/**
 * Rewrites the parts of every linked copy of `item` from the item, in a single commit.
 * Copies whose parts already match are skipped; detached copies are never touched.
 * Returns the number of objects updated.
 */
export function propagateLibraryItem(item: LibraryItem): number {
  const p = state().project;
  const targets = Object.values(p.objects).filter(
    (o) => o.libraryItemId === item.id && o.linkMode === 'linked',
  );
  const stale = targets.filter((o) => signature(partsOf(p, o.id)) !== signature(item.parts));
  if (stale.length === 0) return 0;
  state().commit(`Update ${item.name}`, (d) => {
    for (const o of stale) rewriteFromItem(d, o.id, item);
  });
  return stale.length;
}

/** Turns a copy into a plain object: it forgets its library item and is detached. */
function detachCopy(o: Draft<SceneObject>): void {
  delete o.libraryItemId;
  o.linkMode = 'detached';
}

/**
 * After a library item is deleted: every copy of it in the open project (linked or detached)
 * forgets the item and becomes a detached plain object, in one recorded commit. Returns the
 * number of copies changed.
 */
export function detachLibraryCopies(itemId: Id, name: string): number {
  const p = state().project;
  const copies = Object.values(p.objects).filter((o) => o.libraryItemId === itemId);
  if (copies.length === 0) return 0;
  state().commit(`Detach copies of ${name}`, (d) => {
    for (const o of copies) detachCopy(d.objects[o.id]!);
  });
  return copies.length;
}

/**
 * After opening a project: brings every stale linked copy up to date with the shared library and
 * detaches every copy whose item is no longer in the library (it was deleted while this project
 * was closed), in one commit that is not recorded in the history. Returns the number of objects
 * updated.
 */
export function syncLinkedItems(library: readonly LibraryItem[]): number {
  const p = state().project;
  const byId = new Map(library.map((l) => [l.id, l]));
  const stale: { id: Id; item: LibraryItem }[] = [];
  const orphans: Id[] = [];
  for (const o of Object.values(p.objects)) {
    if (!o.libraryItemId) continue;
    const item = byId.get(o.libraryItemId);
    if (!item) orphans.push(o.id);
    else if (o.linkMode === 'linked' && signature(partsOf(p, o.id)) !== signature(item.parts))
      stale.push({ id: o.id, item });
  }
  if (stale.length === 0 && orphans.length === 0) return 0;
  state().commit(
    'Sync library items',
    (d) => {
      for (const { id, item } of stale) rewriteFromItem(d, id, item);
      for (const id of orphans) detachCopy(d.objects[id]!);
    },
    { record: false },
  );
  return stale.length + orphans.length;
}
