import { beforeEach, describe, expect, it } from 'vitest';
import { checkIntegrity, createEmptyProject, faceKey, type Project } from '@rp/schema';
import { addPreset, updateObject } from '../objects/actions';
import { sliceOf } from '../viewport3d/geometryClient';
import { addCeilingRect, deleteWalls, drawWall } from './actions';
import { computeDirty } from './dirty';
import { useProjectStore } from './projectStore';
import {
  MIXED_MATERIAL,
  faceHasRoom,
  faceMaterialOf,
  floorMaterialOf,
  hasPaintableParts,
  objectMaterialOf,
  roomWallsMaterialOf,
  setCeilingMaterial,
  setFaceMaterial,
  setFloorMaterial,
  setObjectMaterial,
  setPartMaterial,
  setRoomWallsMaterial,
} from './surfaceMaterials';
import { useUiStore } from './uiStore';

const store = () => useProjectStore.getState();
const project = () => store().project;
const variantOf = (p: Project = project()) => {
  const room = Object.values(p.rooms)[0]!;
  return p.variants[room.activeVariantId]!;
};
const roomId = () => Object.keys(project().rooms)[0]!;
const lastLabel = () => store().history.entries.at(-1)!.label;

/** The top wall runs +x, so its right face looks down into the room and its left face outside. */
const topWall = () =>
  Object.values(project().walls).find((w) => project().nodes[w.startNodeId]!.pos.y === 0)!;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
});

describe('wall face materials', () => {
  it('stores the material on the active variant of the room the face looks into', () => {
    const wall = topWall();
    expect(setFaceMaterial(wall.id, 'right', 'paint')).toBe(true);
    expect(variantOf().faceMaterials).toEqual({ [faceKey(wall.id, 'right')]: 'paint' });
    expect(faceMaterialOf(project(), store().derived, wall.id, 'right')).toBe('paint');
    expect(faceMaterialOf(project(), store().derived, wall.id, 'left')).toBeUndefined();
    expect(lastLabel()).toBe('Set wall material');
  });

  it('undoes and redoes in one step and keeps the library untouched', () => {
    const wall = topWall();
    setFaceMaterial(wall.id, 'right', 'paint');
    const entries = store().history.entries.length;
    expect(store().undo()).toBe(true);
    expect(variantOf().faceMaterials).toEqual({});
    expect(store().redo()).toBe(true);
    expect(variantOf().faceMaterials[faceKey(wall.id, 'right')]).toBe('paint');
    expect(store().history.entries).toHaveLength(entries);
  });

  it('deletes the key when cleared and commits nothing for no change', () => {
    const wall = topWall();
    expect(setFaceMaterial(wall.id, 'right', null)).toBe(false);
    setFaceMaterial(wall.id, 'right', 'paint');
    const entries = store().history.entries.length;
    expect(setFaceMaterial(wall.id, 'right', 'paint')).toBe(false);
    expect(store().history.entries).toHaveLength(entries);
    expect(setFaceMaterial(wall.id, 'right', null)).toBe(true);
    expect(Object.keys(variantOf().faceMaterials)).toEqual([]);
  });

  it('refuses a face that looks into no room', () => {
    const wall = topWall();
    expect(faceHasRoom(store().derived, wall.id, 'left')).toBe(false);
    expect(setFaceMaterial(wall.id, 'left', 'paint')).toBe(false);
    expect(useUiStore.getState().message).toMatch(/inside a room/);
    expect(variantOf().faceMaterials).toEqual({});
  });

  it('sets every inner face of a room in one commit', () => {
    const entries = store().history.entries.length;
    expect(setRoomWallsMaterial(roomId(), 'paint')).toBe(true);
    expect(Object.keys(variantOf().faceMaterials)).toHaveLength(4);
    expect(new Set(Object.values(variantOf().faceMaterials))).toEqual(new Set(['paint']));
    expect(store().history.entries).toHaveLength(entries + 1);
    expect(lastLabel()).toBe('Set room wall material');
    expect(roomWallsMaterialOf(project(), store().derived, roomId())).toBe('paint');
    expect(setRoomWallsMaterial(roomId(), 'paint')).toBe(false);
    setFaceMaterial(topWall().id, 'right', 'other');
    expect(roomWallsMaterialOf(project(), store().derived, roomId())).toBe(MIXED_MATERIAL);
    expect(setRoomWallsMaterial(roomId(), null)).toBe(true);
    expect(variantOf().faceMaterials).toEqual({});
    expect(roomWallsMaterialOf(project(), store().derived, roomId())).toBeUndefined();
  });

  it('reports an unknown room', () => {
    expect(setRoomWallsMaterial('nope', 'paint')).toBe(false);
    expect(setFloorMaterial('nope', 'paint')).toBe(false);
    expect(roomWallsMaterialOf(project(), store().derived, 'nope')).toBeUndefined();
  });

  it('passes the material to the new piece when a wall is split', () => {
    const wall = topWall();
    setFaceMaterial(wall.id, 'right', 'paint');
    // a divider from the middle of the top wall to the middle of the bottom wall
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3600 }, 100);
    const p = project();
    const keys = Object.keys(variantOf(p).faceMaterials);
    // the room keeps its id on one side; the other side is a new room with no materials
    expect(keys).toHaveLength(1);
    for (const key of keys) {
      const wallId = key.split(':')[0]!;
      const room = p.rooms[roomId()];
      expect(room).toBeDefined();
      expect(Object.values(p.rooms).some((r) => r.wallIds.includes(wallId))).toBe(true);
    }
    expect(checkIntegrity(p)).toEqual([]);
  });

  it('drops face materials of walls that no longer bound the room', () => {
    setRoomWallsMaterial(roomId(), 'paint');
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3600 }, 100);
    const p = project();
    for (const room of Object.values(p.rooms)) {
      for (const vid of room.variantIds) {
        for (const key of Object.keys(p.variants[vid]!.faceMaterials)) {
          expect(room.wallIds).toContain(key.split(':')[0]);
        }
      }
    }
    expect(checkIntegrity(p)).toEqual([]);
  });

  it('removes the variant, and so the materials, with a deleted room', () => {
    setRoomWallsMaterial(roomId(), 'paint');
    deleteWalls([topWall().id]);
    expect(Object.keys(project().variants)).toHaveLength(0);
    expect(checkIntegrity(project())).toEqual([]);
  });
});

describe('floor and ceiling materials', () => {
  it('sets, reads and clears the floor material of the active variant', () => {
    expect(setFloorMaterial(roomId(), 'oak')).toBe(true);
    expect(variantOf().floorMaterialId).toBe('oak');
    expect(floorMaterialOf(project(), roomId())).toBe('oak');
    expect(lastLabel()).toBe('Set floor material');
    expect(setFloorMaterial(roomId(), 'oak')).toBe(false);
    expect(setFloorMaterial(roomId(), null)).toBe(true);
    expect('floorMaterialId' in variantOf()).toBe(false);
    expect(floorMaterialOf(project(), 'nope')).toBeUndefined();
  });

  it('sets the material of several ceiling sections in one commit', () => {
    addCeilingRect({ x: 100, y: 100 }, { x: 1100, y: 1100 }, 2400);
    const ids = Object.keys(project().ceilings);
    expect(ids.length).toBeGreaterThan(1);
    const entries = store().history.entries.length;
    expect(setCeilingMaterial(ids, 'paint')).toBe(true);
    expect(store().history.entries).toHaveLength(entries + 1);
    expect(lastLabel()).toBe('Set ceiling material');
    for (const id of ids) expect(project().ceilings[id]!.materialId).toBe('paint');
    expect(setCeilingMaterial(ids, 'paint')).toBe(false);
    expect(setCeilingMaterial(['nope'], 'paint')).toBe(false);
    expect(setCeilingMaterial(ids, null)).toBe(true);
    for (const id of ids) expect('materialId' in project().ceilings[id]!).toBe(false);
  });

  it('keeps the material on pieces a new section cuts apart', () => {
    const id = Object.keys(project().ceilings)[0]!;
    setCeilingMaterial([id], 'paint');
    addCeilingRect({ x: 1000, y: 1000 }, { x: 2000, y: 2000 }, 2400);
    const painted = Object.values(project().ceilings).filter((c) => c.materialId === 'paint');
    expect(painted.length).toBeGreaterThan(1);
  });
});

describe('object and part materials', () => {
  it('sets the material on every part of an object in one commit', () => {
    const id = addPreset('cabinet', 2000, 1800)!;
    const parts = project().objects[id]!.partIds;
    expect(parts.length).toBeGreaterThan(1);
    const entries = store().history.entries.length;
    expect(setObjectMaterial([id], 'oak')).toBe(true);
    expect(store().history.entries).toHaveLength(entries + 1);
    expect(lastLabel()).toBe('Set object material');
    for (const pid of parts) expect(project().parts[pid]!.materialId).toBe('oak');
    expect(objectMaterialOf(project(), [id])).toBe('oak');
    expect(setObjectMaterial([id], 'oak')).toBe(false);
    store().undo();
    expect(objectMaterialOf(project(), [id])).toBeUndefined();
  });

  it('reports mixed materials and clears them with null', () => {
    const id = addPreset('cabinet', 2000, 1800)!;
    const [first, second] = project().objects[id]!.partIds;
    expect(setPartMaterial(first!, 'oak')).toBe(true);
    expect(lastLabel()).toBe('Set part material');
    expect(project().parts[second!]!.materialId).toBeUndefined();
    expect(objectMaterialOf(project(), [id])).toBe(MIXED_MATERIAL);
    expect(setPartMaterial(first!, 'oak')).toBe(false);
    expect(setObjectMaterial([id], null)).toBe(true);
    for (const pid of project().objects[id]!.partIds) {
      expect('materialId' in project().parts[pid]!).toBe(false);
    }
  });

  it('applies to all selected objects and to the members of a group', () => {
    const a = addPreset('box', 1000, 1000)!;
    const b = addPreset('box', 3000, 2500)!;
    const entries = store().history.entries.length;
    expect(setObjectMaterial([a, b], 'oak')).toBe(true);
    expect(store().history.entries).toHaveLength(entries + 1);
    expect(objectMaterialOf(project(), [a, b])).toBe('oak');
    expect(hasPaintableParts(project(), [a, b])).toBe(true);
    expect(hasPaintableParts(project(), ['nope'])).toBe(false);
    expect(setObjectMaterial(['nope'], 'oak')).toBe(false);
  });

  it('refuses a locked object and skips locked ones in a selection', () => {
    const a = addPreset('box', 1000, 1000)!;
    const b = addPreset('box', 3000, 2500)!;
    updateObject(a, { locked: true });
    expect(setObjectMaterial([a], 'oak')).toBe(false);
    expect(useUiStore.getState().message).toBe('This object is locked');
    expect(setPartMaterial(project().objects[a]!.partIds[0]!, 'oak')).toBe(false);
    expect(setObjectMaterial([a, b], 'oak')).toBe(true);
    expect(objectMaterialOf(project(), [a])).toBeUndefined();
    expect(objectMaterialOf(project(), [b])).toBe('oak');
  });

  it('leaves imported mesh parts with their own materials', () => {
    const id = addPreset('box', 2000, 1800)!;
    const pid = project().objects[id]!.partIds[0]!;
    store().commit('Make mesh', (d) => {
      d.parts[pid]!.shape = { kind: 'mesh', assetId: 'asset', size: { x: 100, y: 100, z: 100 } };
    });
    expect(hasPaintableParts(project(), [id])).toBe(false);
    expect(setObjectMaterial([id], 'oak')).toBe(false);
    expect(useUiStore.getState().message).toMatch(/own materials/);
    expect(setPartMaterial(pid, 'oak')).toBe(false);
    expect(setPartMaterial('nope', 'oak')).toBe(false);
    expect(project().parts[pid]!.materialId).toBeUndefined();
  });
});

describe('what a material change rebuilds', () => {
  const dirtyOf = (change: () => void) => {
    change();
    return store().change.dirty;
  };

  it('rebuilds only the wall of a changed face', () => {
    const wall = topWall();
    const d = dirtyOf(() => setFaceMaterial(wall.id, 'right', 'paint'));
    expect([...d.walls]).toEqual([wall.id]);
    expect(d.level).toBe(false);
    expect(d.all).toBe(false);
    expect(d.swings).toBe(false);
    const undone = dirtyOf(() => store().undo());
    expect([...undone.walls]).toEqual([wall.id]);
    expect(undone.level).toBe(false);
  });

  it('rebuilds only the level for a floor material', () => {
    const d = dirtyOf(() => setFloorMaterial(roomId(), 'oak'));
    expect(d.level).toBe(true);
    expect(d.walls.size).toBe(0);
  });

  it('rebuilds only the level, no walls, for a ceiling material', () => {
    const id = Object.keys(project().ceilings)[0]!;
    const d = dirtyOf(() => setCeilingMaterial([id], 'paint'));
    expect(d.level).toBe(true);
    expect(d.walls.size).toBe(0);
    expect(dirtyOf(() => setCeilingMaterial([id], null)).walls.size).toBe(0);
  });

  it('rebuilds nothing for an object material', () => {
    const id = addPreset('box', 2000, 1800)!;
    const d = dirtyOf(() => setObjectMaterial([id], 'oak'));
    expect(d.level).toBe(false);
    expect(d.walls.size).toBe(0);
  });

  it('marks every painted wall when a variant is replaced or removed', () => {
    setRoomWallsMaterial(roomId(), 'paint');
    const before = project();
    const vid = variantOf().id;
    const after = { ...before, variants: {} } as Project;
    const d = computeDirty(before, after, [{ op: 'remove', path: ['variants', vid] }]);
    expect(d.level).toBe(true);
    expect(d.walls.size).toBe(4);
    // an unparsable key is ignored
    const odd = { ...before, variants: { [vid]: { ...variantOf(), faceMaterials: { bad: 'x' } } } };
    const d2 = computeDirty(before, odd, [
      { op: 'replace', path: ['variants', vid, 'faceMaterials', 'bad'], value: 'x' },
    ]);
    expect(d2.walls.size).toBe(0);
  });
});

describe('the scene slice', () => {
  it('carries face materials of requested walls only, floors by room key, and ceilings', () => {
    const wall = topWall();
    const all = Object.keys(project().walls);
    setFaceMaterial(wall.id, 'right', 'paint');
    setFloorMaterial(roomId(), 'oak');
    const sectionId = Object.keys(project().ceilings)[0]!;
    setCeilingMaterial([sectionId], 'plaster');

    const slice = sliceOf(project(), all);
    expect(slice.faceMaterials).toEqual({ [wall.id]: { right: 'paint' } });
    expect(Object.values(slice.floorMaterials!)).toEqual(['oak']);
    expect(Object.keys(slice.floorMaterials!)[0]).toBe([...all].sort().join('|'));
    expect(slice.sections.find((s) => s.id === sectionId)!.materialId).toBe('plaster');

    const other = all.find((id) => id !== wall.id)!;
    expect(sliceOf(project(), [other]).faceMaterials).toEqual({});
    // sections without a material carry no key at all
    expect(
      sliceOf(project(), []).sections.every((s) => s.id === sectionId || !('materialId' in s)),
    ).toBe(true);
  });

  it('ignores a face material whose wall left the room, and a missing variant', () => {
    const wall = topWall();
    setFaceMaterial(wall.id, 'right', 'paint');
    const room = Object.values(project().rooms)[0]!;
    const stray: Project = {
      ...project(),
      rooms: { [room.id]: { ...room, wallIds: room.wallIds.filter((w) => w !== wall.id) } },
    };
    expect(sliceOf(stray, [wall.id]).faceMaterials).toEqual({});
    const noVariant: Project = { ...project(), variants: {} };
    expect(sliceOf(noVariant, [wall.id]).faceMaterials).toEqual({});
  });
});

describe('integrity of materials', () => {
  it('passes for a painted room', () => {
    setRoomWallsMaterial(roomId(), 'paint');
    setFloorMaterial(roomId(), 'oak');
    expect(checkIntegrity(project())).toEqual([]);
  });

  it('does not check the library, so a deleted material id is fine', () => {
    setFloorMaterial(roomId(), 'gone');
    expect(checkIntegrity(project())).toEqual([]);
  });
});
