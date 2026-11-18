import { faceKey, type FaceSide, type Id, type Part, type Project } from '@rp/schema';
import { expandToLeaves } from '../objects/selection';
import type { Derived } from './derived';
import { useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';

/**
 * Applying library materials to surfaces. Every apply is one project commit (undoable); the
 * library itself is edited elsewhere (see materialStore.ts). `null` clears a material.
 *
 * Where each surface keeps its material:
 * - a wall face: `RoomVariant.faceMaterials["<wallId>:<side>"]` of the active variant of the room
 *   the face looks into (faces that look into no room cannot take a material yet);
 * - a floor: `RoomVariant.floorMaterialId` of the room's active variant;
 * - a ceiling section: `CeilingSection.materialId`;
 * - an object or part: `Part.materialId` (imported mesh parts keep their embedded materials).
 */

/** What `objectMaterialOf` returns when an object's parts do not share one material. */
export const MIXED_MATERIAL = '~mixed';

const state = () => useProjectStore.getState();
const say = (m: string): false => {
  useUiStore.getState().setMessage(m);
  return false;
};

/** The room a wall face looks into and its active variant, or null when it looks into none. */
function variantOfFace(
  p: Project,
  derived: Derived,
  wallId: Id,
  side: FaceSide,
): { roomId: Id; variantId: Id } | null {
  const roomId = derived.faceRooms.get(wallId)?.[side];
  const room = roomId ? p.rooms[roomId] : undefined;
  return room && p.variants[room.activeVariantId]
    ? { roomId: room.id, variantId: room.activeVariantId }
    : null;
}

/** The material on a wall face (in the active variant of the room it looks into). */
export function faceMaterialOf(
  p: Project,
  derived: Derived,
  wallId: Id,
  side: FaceSide,
): Id | undefined {
  const v = variantOfFace(p, derived, wallId, side);
  return v ? p.variants[v.variantId]!.faceMaterials[faceKey(wallId, side)] : undefined;
}

/** True when a face looks into a room, so it can take a material. */
export const faceHasRoom = (derived: Derived, wallId: Id, side: FaceSide): boolean =>
  !!derived.faceRooms.get(wallId)?.[side];

/** The material shared by every inner face of a room, `undefined` for none, or `MIXED_MATERIAL`. */
export function roomWallsMaterialOf(p: Project, derived: Derived, roomId: Id): Id | undefined {
  const room = p.rooms[roomId];
  const variant = room ? p.variants[room.activeVariantId] : undefined;
  if (!room || !variant) return undefined;
  const seen = new Set<Id | undefined>();
  for (const wallId of room.wallIds) {
    const f = derived.faceRooms.get(wallId);
    for (const side of ['left', 'right'] as const) {
      if (f?.[side] === roomId) seen.add(variant.faceMaterials[faceKey(wallId, side)]);
    }
  }
  if (seen.size > 1) return MIXED_MATERIAL;
  return [...seen][0];
}

export function floorMaterialOf(p: Project, roomId: Id): Id | undefined {
  const room = p.rooms[roomId];
  return room ? p.variants[room.activeVariantId]?.floorMaterialId : undefined;
}

/**
 * The one material shared by the paintable parts of these objects (groups count through their
 * members), `undefined` when none has a material, or `MIXED_MATERIAL` when they differ.
 */
export function objectMaterialOf(p: Project, ids: readonly Id[]): Id | undefined {
  const seen = new Set<Id | undefined>();
  for (const part of paintableParts(p, ids)) seen.add(part.materialId);
  if (seen.size > 1) return MIXED_MATERIAL;
  return [...seen][0];
}

/** True when these objects have at least one part a material can be applied to. */
export const hasPaintableParts = (p: Project, ids: readonly Id[]): boolean =>
  paintableParts(p, ids).length > 0;

function paintableParts(p: Project, ids: readonly Id[]): Part[] {
  const parts: Part[] = [];
  for (const id of expandToLeaves(p.objects, ids)) {
    for (const pid of p.objects[id]?.partIds ?? []) {
      const part = p.parts[pid];
      if (part && part.shape.kind !== 'mesh') parts.push(part);
    }
  }
  return parts;
}

const sameMaterial = (a: Id | undefined, b: Id | null): boolean => (a ?? null) === b;

/** Sets or clears the material on one wall face. */
export function setFaceMaterial(wallId: Id, side: FaceSide, materialId: Id | null): boolean {
  const s = state();
  const v = variantOfFace(s.project, s.derived, wallId, side);
  if (!v) return say('Only faces inside a room can take a material yet');
  const key = faceKey(wallId, side);
  if (sameMaterial(s.project.variants[v.variantId]!.faceMaterials[key], materialId)) return false;
  return s.commit('Set wall material', (d) => {
    const faces = d.variants[v.variantId]!.faceMaterials;
    if (materialId === null) delete faces[key];
    else faces[key] = materialId;
  });
}

/** Sets or clears the material on every inner face of a room, in one commit. */
export function setRoomWallsMaterial(roomId: Id, materialId: Id | null): boolean {
  const s = state();
  const room = s.project.rooms[roomId];
  if (!room) return say('That room no longer exists');
  const variant = s.project.variants[room.activeVariantId];
  if (!variant) return false;
  const faces: string[] = [];
  for (const wallId of room.wallIds) {
    const f = s.derived.faceRooms.get(wallId);
    for (const side of ['left', 'right'] as const) {
      if (f?.[side] === roomId) faces.push(faceKey(wallId, side));
    }
  }
  if (faces.every((key) => sameMaterial(variant.faceMaterials[key], materialId))) return false;
  return s.commit('Set room wall material', (d) => {
    const target = d.variants[room.activeVariantId]!.faceMaterials;
    for (const key of faces) {
      if (materialId === null) delete target[key];
      else target[key] = materialId;
    }
  });
}

/** Sets or clears a room's floor material. */
export function setFloorMaterial(roomId: Id, materialId: Id | null): boolean {
  const s = state();
  const room = s.project.rooms[roomId];
  if (!room || !s.project.variants[room.activeVariantId]) return say('That room no longer exists');
  if (sameMaterial(floorMaterialOf(s.project, roomId), materialId)) return false;
  return s.commit('Set floor material', (d) => {
    const variant = d.variants[room.activeVariantId]!;
    if (materialId === null) delete variant.floorMaterialId;
    else variant.floorMaterialId = materialId;
  });
}

/** Sets or clears the material of ceiling sections, in one commit. */
export function setCeilingMaterial(ids: readonly Id[], materialId: Id | null): boolean {
  const s = state();
  const targets = ids.filter(
    (id) => s.project.ceilings[id] && !sameMaterial(s.project.ceilings[id].materialId, materialId),
  );
  if (targets.length === 0) return false;
  return s.commit('Set ceiling material', (d) => {
    for (const id of targets) {
      const section = d.ceilings[id]!;
      if (materialId === null) delete section.materialId;
      else section.materialId = materialId;
    }
  });
}

/**
 * Sets or clears the material on every part of the given objects (groups apply to their members)
 * in one commit. Locked objects are skipped, and so are imported mesh parts.
 */
export function setObjectMaterial(ids: readonly Id[], materialId: Id | null): boolean {
  const s = state();
  const leaves = expandToLeaves(s.project.objects, ids);
  const open = leaves.filter((id) => !s.project.objects[id]!.locked);
  if (leaves.length > 0 && open.length === 0) return say('This object is locked');
  const parts = paintableParts(s.project, open);
  if (parts.length === 0) {
    return leaves.length > 0 ? say('Imported models keep their own materials') : false;
  }
  const targets = parts.filter((p) => !sameMaterial(p.materialId, materialId));
  if (targets.length === 0) return false;
  return s.commit('Set object material', (d) => {
    for (const part of targets) {
      const draft = d.parts[part.id]!;
      if (materialId === null) delete draft.materialId;
      else draft.materialId = materialId;
    }
  });
}

/** Sets or clears the material of one part. */
export function setPartMaterial(partId: Id, materialId: Id | null): boolean {
  const s = state();
  const part = s.project.parts[partId];
  if (!part) return false;
  if (s.project.objects[part.objectId]?.locked) return say('This object is locked');
  if (part.shape.kind === 'mesh') return say('Imported models keep their own materials');
  if (sameMaterial(part.materialId, materialId)) return false;
  return s.commit('Set part material', (d) => {
    const draft = d.parts[partId]!;
    if (materialId === null) delete draft.materialId;
    else draft.materialId = materialId;
  });
}
