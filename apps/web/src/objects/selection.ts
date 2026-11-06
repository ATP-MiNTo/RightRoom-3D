import type { Id, SceneObject } from '@rp/schema';

type Objects = Record<Id, SceneObject>;

/** Leaf objects a selection acts on: groups expand to their members. */
export function expandToLeaves(objects: Objects, ids: readonly Id[]): Id[] {
  const out = new Set<Id>();
  for (const id of ids) {
    const o = objects[id];
    if (!o) continue;
    if (o.childObjectIds?.length) {
      for (const c of o.childObjectIds) if (objects[c]) out.add(c);
    } else {
      out.add(id);
    }
  }
  return [...out];
}

/** What a click on an object selects: its group if it has one, unless drilled in. */
export function clickTarget(objects: Objects, id: Id, drill: boolean): Id {
  const o = objects[id];
  return !drill && o?.groupId && objects[o.groupId] ? o.groupId : id;
}

export type GroupCheck = { ok: true } | { ok: false; reason: string };

/** Groups hold plain objects only: no group of groups, and an object is in one group at most. */
export function canGroup(objects: Objects, ids: readonly Id[]): GroupCheck {
  if (ids.length < 2) return { ok: false, reason: 'Select at least two objects to group them' };
  for (const id of ids) {
    const o = objects[id];
    if (!o) return { ok: false, reason: 'Unknown object' };
    if (o.childObjectIds) return { ok: false, reason: 'A group cannot contain another group' };
    if (o.groupId) return { ok: false, reason: `${o.name} is already in a group` };
  }
  const rooms = new Set(ids.map((id) => objects[id]!.roomId));
  if (rooms.size > 1) return { ok: false, reason: 'Objects in different rooms cannot be grouped' };
  return { ok: true };
}
