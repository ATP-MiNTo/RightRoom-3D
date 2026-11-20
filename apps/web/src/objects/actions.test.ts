import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, type Id, type LibraryItem } from '@rp/schema';
import { deleteWalls, drawWall, previewDeleteWalls } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { defaultPlacement } from './defaultPlacement';
import { partBox } from './partBox';
import {
  addPreset,
  alignObjects,
  deleteObjects,
  detachLibraryCopies,
  duplicateObjects,
  groupObjects,
  makeGroupLibraryItem,
  makeLibraryItem,
  mirrorObject,
  moveObjects,
  partsOf,
  placeLibraryItem,
  placeObjects,
  roomAt,
  propagateLibraryItem,
  lowestPoint,
  resizeObject,
  restOnFloor,
  rotateObjects,
  setElevation,
  setLean,
  sizeOfObject,
  syncLinkedItems,
  ungroupObjects,
  updateObject,
  updatePart,
} from './actions';

const store = () => useProjectStore.getState();
const project = () => store().project;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
});

const add = (preset: Parameters<typeof addPreset>[0], x = 2000, z = 1800): Id =>
  addPreset(preset, x, z)!;

describe('adding objects', () => {
  it('places a preset in the room under the point and undoes in one step', () => {
    const id = add('cabinet');
    const o = project().objects[id]!;
    expect(o.roomId).toBe(Object.keys(project().rooms)[0]);
    expect(partsOf(project(), id)).toHaveLength(o.partIds.length);
    expect(sizeOfObject(project(), id)).toEqual({ w: 800, d: 600, h: 720 });
    store().undo();
    expect(project().objects[id]).toBeUndefined();
    expect(Object.keys(project().parts)).toHaveLength(0);
  });

  it('asks for a room first when the project has none', () => {
    store().loadProject(createEmptyProject('Empty'));
    expect(addPreset('box', 1000, 1000)).toBeNull();
    expect(useUiStore.getState().message).toMatch(/room/i);
    expect(Object.keys(project().objects)).toHaveLength(0);
  });

  it('hangs a beam near the ceiling', () => {
    const id = add('beam');
    expect(id).toBeTruthy();
    expect(project().objects[id]?.position.y).toBe(2500);
  });
});

describe('resizing', () => {
  it('stretches the cabinet and keeps the legs 5 cm wide at the corners', () => {
    const id = add('cabinet');
    expect(resizeObject(id, { w: 1200, d: 600, h: 720 })).toBe(true);
    expect(sizeOfObject(project(), id).w).toBe(1200);
    const leg = partsOf(project(), id).find((p) => p.name === 'Leg front-left')!;
    expect(leg.shape).toMatchObject({ size: { x: 50 } });
    expect(leg.position.x - 25).toBe(-600);
    expect(store().history.cursor).toBe(store().history.lastSeq);
  });

  it('keeps local anchors when the object is mirrored', () => {
    const id = add('cabinet');
    mirrorObject(id);
    expect(resizeObject(id, { w: 1200, d: 600, h: 720 })).toBe(true);
    expect(project().objects[id]!.mirrorX).toBe(true);
    const leg = partsOf(project(), id).find((p) => p.name === 'Leg front-left')!;
    expect(leg.position.x - 25).toBe(-600);
    expect(sizeOfObject(project(), id).w).toBe(1200);
  });

  it('does nothing for the same size, rejects tiny sizes and locked objects', () => {
    const id = add('box');
    const size = sizeOfObject(project(), id);
    expect(resizeObject(id, size)).toBe(false);
    expect(resizeObject(id, { ...size, w: 5 })).toBe(false);
    expect(useUiStore.getState().message).toMatch(/1 cm/);
    updateObject(id, { locked: true });
    expect(resizeObject(id, { ...size, w: 700 })).toBe(false);
  });
});

describe('edits', () => {
  it('updates objects and parts, deleting keys set to undefined', () => {
    const id = add('box');
    updateObject(id, { name: 'Crate', clearance: { front: 500, back: 0, left: 0, right: 0 } });
    expect(project().objects[id]!.name).toBe('Crate');
    updateObject(id, { clearance: undefined });
    expect('clearance' in project().objects[id]!).toBe(false);
    const part = partsOf(project(), id)[0]!;
    expect(updatePart(part.id, { name: 'Body' })).toBe(true);
    expect(project().parts[part.id]!.name).toBe('Body');
  });

  it('moves, places and rotates unlocked objects only', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 3000, 1000);
    updateObject(b, { locked: true });
    moveObjects([a, b], { x: 100, z: 50 });
    expect(project().objects[a]!.position).toMatchObject({ x: 1100, z: 1050 });
    expect(project().objects[b]!.position).toMatchObject({ x: 3000, z: 1000 });
    placeObjects({ [a]: { x: 1234, y: 0, z: 2000 } });
    expect(project().objects[a]!.position).toMatchObject({ x: 1234, z: 2000 });
    rotateObjects([a], 90);
    expect(project().objects[a]!.rotation.y).toBe(90);
    store().undo();
    expect(project().objects[a]!.rotation.y).toBe(0);
  });

  it('rotates a pair about their common centre', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    rotateObjects([a, b], 90);
    expect(project().objects[a]!.position).toMatchObject({ x: 1500, z: 1500 });
    expect(project().objects[b]!.position).toMatchObject({ x: 1500, z: 500 });
  });

  it('aligns objects on an axis', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1500);
    alignObjects([a, b], 'z', 'min');
    expect(project().objects[b]!.position.z).toBe(1000);
  });

  it('mirrors a cabinet by setting only mirrorX, leaving every part untouched', () => {
    const id = add('cabinet');
    const before = structuredClone(partsOf(project(), id));
    mirrorObject(id);
    expect(project().objects[id]!.mirrorX).toBe(true);
    expect(partsOf(project(), id)).toEqual(before);
  });

  it('returns exactly to the original after mirroring twice, leaving no mirrorX key', () => {
    const id = add('cabinet');
    const part = partsOf(project(), id)[0]!;
    updatePart(part.id, { rotation: { x: 0, y: 30, z: 0 } });
    const before = structuredClone(project());
    mirrorObject(id);
    expect(project()).not.toEqual(before);
    mirrorObject(id);
    expect(project()).toEqual(before);
    expect('mirrorX' in project().objects[id]!).toBe(false);
  });

  it('refuses to mirror locked objects and groups', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    const g = groupObjects([a, b])!;
    expect(mirrorObject(g)).toBe(false);
    updateObject(a, { locked: true });
    expect(mirrorObject(a)).toBe(false);
    expect('mirrorX' in project().objects[a]!).toBe(false);
  });

  it('deletes objects with their parts', () => {
    const id = add('cabinet');
    expect(deleteObjects([id])).toBe(true);
    expect(project().objects[id]).toBeUndefined();
    expect(Object.keys(project().parts)).toHaveLength(0);
  });
});

describe('duplicate and groups', () => {
  it('duplicates with fresh ids, shifted 10 cm', () => {
    const id = add('cabinet');
    const [copy] = duplicateObjects([id]);
    const c = project().objects[copy!]!;
    expect(c.position.x).toBe(project().objects[id]!.position.x + 100);
    expect(c.partIds.some((p) => project().objects[id]!.partIds.includes(p))).toBe(false);
    expect(partsOf(project(), copy!).every((p) => p.objectId === copy)).toBe(true);
  });

  it('groups, moves members together and ungroups', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    const g = groupObjects([a, b])!;
    expect(project().objects[a]!.groupId).toBe(g);
    expect(groupObjects([a, add('box', 3000, 1000)])).toBeNull();
    moveObjects([g], { x: 10, z: 0 });
    expect(project().objects[a]!.position.x).toBe(1010);
    expect(project().objects[b]!.position.x).toBe(2010);
    const [gc] = duplicateObjects([g]);
    expect(project().objects[gc!]!.childObjectIds).toHaveLength(2);
    expect(ungroupObjects([g])).toBe(true);
    expect(project().objects[g]).toBeUndefined();
    expect(project().objects[a]!.groupId).toBeUndefined();
    expect(ungroupObjects([a])).toBe(false);
  });
});

describe('deleting groups with locked members', () => {
  it('keeps the locked member of a pair and dissolves the group', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    const g = groupObjects([a, b])!;
    updateObject(b, { locked: true });
    expect(deleteObjects([g])).toBe(true);
    expect(project().objects[a]).toBeUndefined();
    expect(project().objects[b]).toBeDefined();
    expect(project().objects[b]!.groupId).toBeUndefined();
    expect(project().objects[g]).toBeUndefined();
  });

  it('deletes the unlocked members of a trio and leaves the locked one ungrouped', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    const c = add('box', 3000, 1000);
    const g = groupObjects([a, b, c])!;
    updateObject(c, { locked: true });
    expect(deleteObjects([g])).toBe(true);
    expect(project().objects[a]).toBeUndefined();
    expect(project().objects[b]).toBeUndefined();
    expect(project().objects[c]).toBeDefined();
    expect('groupId' in project().objects[c]!).toBe(false);
    expect(project().objects[g]).toBeUndefined();
  });

  it('refuses when every member is locked and changes nothing', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    const g = groupObjects([a, b])!;
    updateObject(a, { locked: true });
    updateObject(b, { locked: true });
    const before = project();
    expect(deleteObjects([g])).toBe(false);
    expect(project()).toBe(before);
    expect(useUiStore.getState().message).toMatch(/locked/i);
  });
});

describe('objects outside every room', () => {
  const OUT = { x: 9000, z: 9000 };

  it('places a preset without a room key when the point is outside every room', () => {
    const id = add('box', OUT.x, OUT.z);
    const o = project().objects[id]!;
    expect('roomId' in o).toBe(false);
    expect('variantId' in o).toBe(false);
    expect(o.position).toMatchObject({ x: OUT.x, z: OUT.z });
  });

  it('still says to draw a room first when the project has no rooms at all', () => {
    store().loadProject(createEmptyProject('Bare'));
    expect(addPreset('box', 1000, 1000)).toBeNull();
    expect(useUiStore.getState().message).toMatch(/draw a room first/i);
  });

  it('places library items outside every room without a room key', () => {
    const src = add('cabinet', 1000, 1000);
    const item = makeLibraryItem(project(), src, { name: 'C', category: 'f', tags: [] })!;
    const out = placeLibraryItem(item, OUT.x, OUT.z, 'linked')!;
    expect('roomId' in project().objects[out]!).toBe(false);
    const inside = placeLibraryItem(item, 2000, 1000, 'linked')!;
    expect(project().objects[inside]!.roomId).toBeDefined();
  });

  it('keeps an object standing outside when room 1 is removed', () => {
    const roomId = Object.keys(project().rooms)[0]!;
    const outside = add('box', OUT.x, OUT.z);
    const inside = add('box', 2000, 1800);
    deleteWalls(project().rooms[roomId]!.wallIds);
    expect(project().rooms[roomId]).toBeUndefined();
    expect(project().objects[inside]).toBeUndefined();
    expect(project().objects[outside]).toBeDefined();
  });

  it('does not count objects outside any room when asking what a wall delete would remove', () => {
    const room = Object.values(project().rooms)[0]!;
    add('box', OUT.x, OUT.z);
    expect(previewDeleteWalls([room.wallIds[0]!])).toEqual([]);
    add('box', 2000, 1800);
    expect(previewDeleteWalls([room.wallIds[0]!])).toEqual([
      { roomId: room.id, name: room.name, objectCount: 1 },
    ]);
  });

  it('drops the room of an object moved out of every room and sets it again on return', () => {
    const roomId = Object.keys(project().rooms)[0]!;
    const id = add('box', 2000, 1800);
    expect(project().objects[id]!.roomId).toBe(roomId);
    placeObjects({ [id]: { x: OUT.x, y: 0, z: OUT.z } });
    expect('roomId' in project().objects[id]!).toBe(false);
    expect('variantId' in project().objects[id]!).toBe(false);
    placeObjects({ [id]: { x: 2000, y: 0, z: 1800 } });
    expect(project().objects[id]!.roomId).toBe(roomId);
    expect(project().objects[id]!.variantId).toBe(project().rooms[roomId]!.activeVariantId);
  });

  it('groups objects outside every room, and the group has no room either', () => {
    const a = add('box', OUT.x, OUT.z);
    const b = add('box', OUT.x + 1000, OUT.z);
    const g = groupObjects([a, b])!;
    expect(g).toBeTruthy();
    expect('roomId' in project().objects[g]!).toBe(false);
    expect('variantId' in project().objects[g]!).toBe(false);
    const inside = add('box', 2000, 1800);
    expect(groupObjects([inside, add('box', OUT.x, OUT.z + 1000)])).toBeNull();
    expect(useUiStore.getState().message).toMatch(/different rooms/i);
  });

  it('gives a group the room under its centre when members move back inside', () => {
    const roomId = Object.keys(project().rooms)[0]!;
    const a = add('box', OUT.x, OUT.z);
    const b = add('box', OUT.x + 1000, OUT.z);
    const g = groupObjects([a, b])!;
    moveObjects([g], { x: -OUT.x + 1500, z: -OUT.z + 1500 });
    for (const id of [a, b, g]) expect(project().objects[id]!.roomId).toBe(roomId);
  });
});

describe('default placement in an L-shaped room', () => {
  it('puts toolbar-added objects inside the room even when its bounding-box centre is outside', () => {
    store().loadProject(createEmptyProject('L'));
    const pts = [
      [0, 0],
      [6000, 0],
      [6000, 1000],
      [1000, 1000],
      [1000, 6000],
      [0, 6000],
    ] as const;
    pts.forEach(([x, y], i) => {
      const [nx, ny] = pts[(i + 1) % pts.length]!;
      drawWall({ x, y }, { x: nx, y: ny }, 100);
    });
    const roomId = Object.keys(project().rooms)[0]!;
    expect(roomAt(project(), store().derived, 3000, 3000)).toBeNull();
    const at = defaultPlacement();
    const id = addPreset('box', at.x, at.z)!;
    expect(project().objects[id]!.roomId).toBe(roomId);
  });
});

describe('rooms of moved objects and groups', () => {
  /** A second 4000 x 3500 room to the right of the one drawn in beforeEach. */
  function secondRoom() {
    drawWall({ x: 6000, y: 0 }, { x: 10100, y: 0 }, 100);
    drawWall({ x: 10100, y: 0 }, { x: 10100, y: 3600 }, 100);
    drawWall({ x: 10100, y: 3600 }, { x: 6000, y: 3600 }, 100);
    drawWall({ x: 6000, y: 3600 }, { x: 6000, y: 0 }, 100);
    return {
      one: roomAt(project(), store().derived, 2000, 1800)!.roomId,
      two: roomAt(project(), store().derived, 8000, 1800)!.roomId,
    };
  }

  it('assigns a grouped object dragged into another room, and moves its group', () => {
    const rooms = secondRoom();
    expect(rooms.one).not.toBe(rooms.two);
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    const g = groupObjects([a, b])!;
    expect(project().objects[g]!.roomId).toBe(rooms.one);

    placeObjects({ [a]: { x: 7000, y: 0, z: 1000 }, [b]: { x: 8000, y: 0, z: 1000 } });

    for (const id of [a, b, g]) {
      expect(project().objects[id]!.roomId).toBe(rooms.two);
      expect(project().objects[id]!.variantId).toBe(project().rooms[rooms.two]!.activeVariantId);
    }
    expect(project().objects[g]!.position).toMatchObject({ x: 7500, z: 1000 });
  });

  it('assigns a whole group moved by a delta, and each member by its own position', () => {
    const rooms = secondRoom();
    const a = add('box', 1000, 1000);
    const b = add('box', 3000, 1000);
    const g = groupObjects([a, b])!;
    moveObjects([g], { x: 6000, z: 0 });
    expect(project().objects[g]!.position).toMatchObject({ x: 8000, z: 1000 });
    expect(project().objects[a]!.roomId).toBe(rooms.two);
    expect(project().objects[b]!.roomId).toBe(rooms.two);
    expect(project().objects[g]!.roomId).toBe(rooms.two);
  });

  it('keeps furniture that moved out of a room when that room is deleted', () => {
    const rooms = secondRoom();
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    const g = groupObjects([a, b])!;
    placeObjects({ [a]: { x: 7000, y: 0, z: 1000 }, [b]: { x: 8000, y: 0, z: 1000 } });
    deleteWalls(project().rooms[rooms.one]!.wallIds);
    expect(project().rooms[rooms.one]).toBeUndefined();
    for (const id of [a, b, g]) expect(project().objects[id]).toBeDefined();
  });

  it('keeps the room of an object that is nudged without leaving it', () => {
    const rooms = secondRoom();
    const a = add('box', 8000, 1000);
    expect(project().objects[a]!.roomId).toBe(rooms.two);
    moveObjects([a], { x: 10, z: 0 });
    expect(project().objects[a]!.roomId).toBe(rooms.two);
  });
});

describe('library items', () => {
  const legWidth = (id: Id) =>
    (
      partsOf(project(), id).find((p) => p.name === 'Leg front-left')!.shape as {
        size: { x: number };
      }
    ).size.x;

  const withLibrary = (): { item: LibraryItem; linked: Id; detached: Id } => {
    const src = add('cabinet', 1000, 1000);
    const item = makeLibraryItem(project(), src, {
      name: 'Cabinet',
      category: 'furniture',
      tags: [],
    })!;
    const linked = placeLibraryItem(item, 2000, 1000, 'linked')!;
    const detached = placeLibraryItem(item, 3000, 1000, 'detached')!;
    return { item, linked, detached };
  };

  it('stores parts as templates without ids', () => {
    const { item } = withLibrary();
    expect(item.parts[0]).not.toHaveProperty('id');
    expect(item.parts[0]).not.toHaveProperty('objectId');
    expect(item.dims).toEqual({ w: 800, d: 600, h: 720 });
  });

  it('propagates to linked copies only, in one history entry', () => {
    const { item, linked, detached } = withLibrary();
    const before = store().history.lastSeq;
    const edited: LibraryItem = {
      ...item,
      parts: item.parts.map((p) =>
        p.name === 'Leg front-left'
          ? { ...p, shape: { kind: 'box', size: { x: 80, y: 100, z: 50 } } }
          : p,
      ),
    };
    expect(propagateLibraryItem(edited)).toBe(1);
    expect(store().history.lastSeq).toBe(before + 1);
    expect(legWidth(linked)).toBe(80);
    expect(legWidth(detached)).toBe(50);
    expect(propagateLibraryItem(edited)).toBe(0);
  });

  it('syncs linked copies on project open without touching detached ones', () => {
    const { item, linked, detached } = withLibrary();
    const edited: LibraryItem = {
      ...item,
      parts: item.parts.map((p) =>
        p.name === 'Leg front-left'
          ? { ...p, shape: { kind: 'box', size: { x: 90, y: 100, z: 50 } } }
          : p,
      ),
    };
    expect(syncLinkedItems([edited])).toBe(1);
    expect(legWidth(linked)).toBe(90);
    expect(legWidth(detached)).toBe(50);
    expect(syncLinkedItems([edited])).toBe(0);
  });

  it('detaches copies of an item that is no longer in the library on open, unrecorded', () => {
    const { item, linked, detached } = withLibrary();
    const other = add('box', 500, 500);
    const { lastSeq, cursor } = store().history;
    expect(syncLinkedItems([])).toBe(2);
    for (const id of [linked, detached]) {
      expect('libraryItemId' in project().objects[id]!).toBe(false);
      expect(project().objects[id]!.linkMode).toBe('detached');
    }
    expect(project().objects[other]!.linkMode).toBeUndefined();
    expect(store().history.lastSeq).toBe(lastSeq);
    expect(store().history.cursor).toBe(cursor);
    // nothing is left to heal, even once the item is back
    expect(syncLinkedItems([item])).toBe(0);
  });

  it('detaches every copy of a deleted item in one undoable commit', () => {
    const { item, linked, detached } = withLibrary();
    const src = Object.values(project().objects).find((o) => !o.libraryItemId)!.id;
    store().commit('Link', (d) => {
      d.objects[src]!.libraryItemId = item.id;
      d.objects[src]!.linkMode = 'linked';
    });
    const before = store().history.lastSeq;
    expect(detachLibraryCopies(item.id, item.name)).toBe(3);
    expect(store().history.lastSeq).toBe(before + 1);
    for (const id of [src, linked, detached]) {
      expect('libraryItemId' in project().objects[id]!).toBe(false);
      expect(project().objects[id]!.linkMode).toBe('detached');
    }
    expect(detachLibraryCopies(item.id, item.name)).toBe(0);
    store().undo();
    expect(project().objects[linked]!.libraryItemId).toBe(item.id);
    expect(project().objects[linked]!.linkMode).toBe('linked');
  });

  describe('syncing on open', () => {
    const edit = (item: LibraryItem, width: number): LibraryItem => ({
      ...item,
      parts: item.parts.map((p) =>
        p.name === 'Leg front-left'
          ? { ...p, shape: { kind: 'box', size: { x: width, y: 100, z: 50 } } }
          : p,
      ),
    });

    it('keeps the history cursor and redo branch intact', () => {
      const { item, linked } = withLibrary();
      const moved = add('box', 500, 500);
      store().undo();
      const { lastSeq, cursor, entries } = store().history;
      const journal = store().journal;
      expect(cursor).toBeLessThan(lastSeq);
      expect(syncLinkedItems([edit(item, 90)])).toBe(1);
      expect(legWidth(linked)).toBe(90);
      expect(store().history.lastSeq).toBe(lastSeq);
      expect(store().history.cursor).toBe(cursor);
      expect(store().history.entries).toBe(entries);
      expect(store().journal).toBe(journal);
      expect(store().saveStatus).toBe('unsaved');
      expect(store().redo()).toBe(true);
      expect(project().objects[moved]).toBeDefined();
    });

    it('applies two stale items in one commit', () => {
      const first = withLibrary();
      const src2 = add('cabinet', 1000, 2500);
      const item2 = makeLibraryItem(project(), src2, { name: 'Cab 2', category: 'f', tags: [] })!;
      const linked2 = placeLibraryItem(item2, 2000, 2500, 'linked')!;
      const version = store().change.version;
      expect(syncLinkedItems([edit(first.item, 90), edit(item2, 70)])).toBe(2);
      expect(store().change.version).toBe(version + 1);
      expect(legWidth(first.linked)).toBe(90);
      expect(legWidth(linked2)).toBe(70);
      expect(legWidth(first.detached)).toBe(50);
    });

    it('does not commit when nothing is stale', () => {
      const { item } = withLibrary();
      const version = store().change.version;
      expect(syncLinkedItems([item])).toBe(0);
      expect(store().change.version).toBe(version);
    });
  });

  it('keeps a mirrored linked copy equal to its item and mirrored', () => {
    const { item, linked } = withLibrary();
    mirrorObject(linked);
    expect(project().objects[linked]!.mirrorX).toBe(true);
    expect(partsOf(project(), linked).map(({ id: _i, objectId: _o, ...tpl }) => tpl)).toEqual(
      item.parts,
    );
  });

  it('does not count a mirrored linked copy as stale when the project reopens', () => {
    const { item, linked } = withLibrary();
    mirrorObject(linked);
    const before = structuredClone(project());
    expect(syncLinkedItems([item])).toBe(0);
    expect(project()).toEqual(before);
    expect(project().objects[linked]!.mirrorX).toBe(true);
  });

  it('propagates an edited item into a mirrored copy without un-mirroring it', () => {
    const { item, linked } = withLibrary();
    mirrorObject(linked);
    const edited: LibraryItem = {
      ...item,
      parts: item.parts.map((p) =>
        p.name === 'Leg front-left'
          ? { ...p, shape: { kind: 'box', size: { x: 80, y: 100, z: 50 } } }
          : p,
      ),
    };
    expect(propagateLibraryItem(edited)).toBe(1);
    expect(legWidth(linked)).toBe(80);
    expect(project().objects[linked]!.mirrorX).toBe(true);
    expect(syncLinkedItems([edited])).toBe(0);
  });

  it('saves a mirrored object with unmirrored parts and its mirror, and places mirrored copies', () => {
    const src = add('cabinet', 1000, 1000);
    const plain = makeLibraryItem(project(), src, { name: 'C', category: 'f', tags: [] })!;
    expect('mirrorX' in plain).toBe(false);
    mirrorObject(src);
    const item = makeLibraryItem(project(), src, { name: 'C', category: 'f', tags: [] })!;
    expect(item.mirrorX).toBe(true);
    expect(item.parts).toEqual(plain.parts);
    const copy = placeLibraryItem(item, 3000, 1000, 'linked')!;
    expect(project().objects[copy]!.mirrorX).toBe(true);
    const unmirrored = placeLibraryItem(plain, 3000, 2000, 'linked')!;
    expect('mirrorX' in project().objects[unmirrored]!).toBe(false);
    expect(syncLinkedItems([item, plain])).toBe(0);
  });

  describe('a group saved as one item', () => {
    const worldBox = (ids: Id[]) => {
      const boxes = ids.flatMap((id) => {
        const o = project().objects[id]!;
        const t = (o.rotation.y * Math.PI) / 180;
        return partsOf(project(), id).flatMap((part) => {
          const b = partBox(part);
          return [b.x.min, b.x.max].flatMap((x0) =>
            [b.z.min, b.z.max].map((z0) => {
              const x = o.mirrorX ? -x0 : x0;
              return {
                x: o.position.x + x * Math.cos(t) + z0 * Math.sin(t),
                z: o.position.z - x * Math.sin(t) + z0 * Math.cos(t),
                y0: o.position.y + b.y.min,
                y1: o.position.y + b.y.max,
              };
            }),
          );
        });
      });
      const r = (v: number) => Math.round(v * 1000) / 1000;
      return {
        x: [r(Math.min(...boxes.map((b) => b.x))), r(Math.max(...boxes.map((b) => b.x)))],
        z: [r(Math.min(...boxes.map((b) => b.z))), r(Math.max(...boxes.map((b) => b.z)))],
        y: [r(Math.min(...boxes.map((b) => b.y0))), r(Math.max(...boxes.map((b) => b.y1)))],
      };
    };

    it('places one plain object covering exactly what the group covered', () => {
      const a = add('cabinet', 1200, 1500);
      const b = add('shelf', 2400, 1700);
      rotateObjects([b], 90);
      mirrorObject(a);
      const gid = groupObjects([a, b])!;
      const g = project().objects[gid]!;
      const made = makeGroupLibraryItem(project(), gid, {
        name: 'Wall unit',
        category: 'f',
        tags: ['x'],
      });
      if (typeof made === 'string') throw new Error(made);
      expect(made.tags).toEqual(['x']);
      expect('mirrorX' in made).toBe(false);
      const total = made.parts.length;
      expect(total).toBe(partsOf(project(), a).length + partsOf(project(), b).length);
      const before = worldBox([a, b]);
      // place it where the group's footprint centre was
      const cx = (before.x[0]! + before.x[1]!) / 2;
      const cz = (before.z[0]! + before.z[1]!) / 2;
      const copy = placeLibraryItem(made, cx, cz, 'linked')!;
      const o = project().objects[copy]!;
      expect(o.childObjectIds).toBeUndefined();
      expect(o.name).toBe('Wall unit');
      expect(worldBox([copy])).toEqual(before);
      expect(sizeOfObject(project(), copy)).toEqual(made.dims);
      expect(g.childObjectIds).toEqual([a, b]);
    });

    it('refuses a group with a leaning member and says why', () => {
      const a = add('cabinet', 1200, 1500);
      const b = add('box', 2400, 1700);
      setLean(b, 'x', 10);
      const gid = groupObjects([a, b])!;
      const made = makeGroupLibraryItem(project(), gid, { name: 'G', category: 'f', tags: [] });
      expect(typeof made).toBe('string');
      expect(made).toContain('leans');
      expect(makeGroupLibraryItem(project(), a, { name: 'G', category: 'f', tags: [] })).toBe(
        'Select a group to save it as one item',
      );
    });
  });

  it('refuses to place when the project has no room', () => {
    const { item } = withLibrary();
    store().loadProject(createEmptyProject('Empty'));
    expect(placeLibraryItem(item, 1000, 1000, 'linked')).toBeNull();
  });
});

describe('lean and elevation', () => {
  const rot = (id: Id) => project().objects[id]!.rotation;
  const say = () => useUiStore.getState().message;

  it('sets tilt and pivot in one commit each and undoes them', () => {
    const id = add('cabinet');
    const before = store().history.cursor;
    expect(setLean(id, 'x', 20)).toBe(true);
    expect(setLean(id, 'z', -35.5)).toBe(true);
    expect(rot(id)).toEqual({ x: 20, y: 0, z: -35.5 });
    expect(store().history.cursor).toBe(before + 2);
    store().undo();
    expect(rot(id).z).toBe(0);
  });

  it('keeps the swivel untouched and normalised by rotateObjects', () => {
    const id = add('cabinet');
    setLean(id, 'x', 10);
    rotateObjects([id], -30);
    expect(rot(id)).toEqual({ x: 10, y: 330, z: 0 });
  });

  it('refuses a lean beyond a quarter turn, or not a number, with a message', () => {
    const id = add('cabinet');
    const before = store().history.cursor;
    for (const v of [91, -90.5, Number.NaN, Infinity]) {
      say();
      expect(setLean(id, 'x', v)).toBe(false);
      expect(say()).toMatch(/Tilt must be between -90 and 90/);
    }
    expect(setLean(id, 'z', 120)).toBe(false);
    expect(say()).toMatch(/Pivot must be between -90 and 90/);
    expect(store().history.cursor).toBe(before);
    expect(setLean(id, 'x', 90)).toBe(true);
    expect(setLean(id, 'x', -90)).toBe(true);
  });

  it('makes no commit for an unchanged lean and refuses a locked or missing object', () => {
    const id = add('cabinet');
    const before = store().history.cursor;
    expect(setLean(id, 'x', 0)).toBe(false);
    updateObject(id, { locked: true });
    const locked = store().history.cursor;
    expect(setLean(id, 'z', 10)).toBe(false);
    expect(say()).toMatch(/locked/);
    expect(setElevation(id, 300)).toBe(false);
    expect(restOnFloor(id)).toBe(false);
    expect(store().history.cursor).toBe(locked);
    expect(before).toBeLessThan(locked);
    expect(setLean('nope', 'x', 10)).toBe(false);
  });

  it('sets the elevation of the origin and rejects fractions, a negative value and the sky', () => {
    const id = add('cabinet');
    expect(setElevation(id, 450)).toBe(true);
    expect(project().objects[id]!.position.y).toBe(450);
    expect(setElevation(id, 450)).toBe(false);
    for (const v of [12.5, Number.NaN]) {
      expect(setElevation(id, v)).toBe(false);
      expect(say()).toMatch(/whole number/);
    }
    expect(setElevation(id, -10)).toBe(false);
    expect(say()).toMatch(/below the floor/);
    expect(setElevation(id, 10001)).toBe(false);
    expect(project().objects[id]!.position.y).toBe(450);
  });

  it('lets a leaning object sit lower, because its origin is not its lowest point', () => {
    const id = add('cabinet');
    setLean(id, 'x', 30);
    expect(setElevation(id, -50)).toBe(true);
    expect(project().objects[id]!.position.y).toBe(-50);
  });

  it('moves group members by the same amount when the group is raised', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    setElevation(b, 100);
    const g = groupObjects([a, b])!;
    const before = store().history.cursor;
    expect(setElevation(g, 300)).toBe(true);
    expect(store().history.cursor).toBe(before + 1);
    expect(project().objects[a]!.position.y).toBe(300);
    expect(project().objects[b]!.position.y).toBe(400);
    expect(setElevation(g, 0)).toBe(true);
    expect(project().objects[b]!.position.y).toBe(100);
  });

  it('carries a dy to group members through placeObjects, and keeps the group rotation at 0', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    setLean(a, 'x', 10);
    const g = groupObjects([a, b])!;
    expect(rot(g)).toEqual({ x: 0, y: 0, z: 0 });
    const pos = project().objects[g]!.position;
    placeObjects({ [g]: { ...pos, x: pos.x + 100, y: 50 } });
    expect(project().objects[a]!.position).toMatchObject({ x: 1100, y: 50 });
    expect(project().objects[b]!.position).toMatchObject({ x: 2100, y: 50 });
  });

  it('refuses to lower a group below the floor', () => {
    const a = add('box', 1000, 1000);
    const b = add('box', 2000, 1000);
    const g = groupObjects([a, b])!;
    expect(setElevation(g, -20)).toBe(false);
    expect(say()).toMatch(/below the floor/);
  });

  it('rests a leaning object on the floor in one commit, lowest point at 0', () => {
    const id = add('cabinet');
    setLean(id, 'x', 30);
    setLean(id, 'z', 20);
    expect(lowestPoint(project(), id)).toBeLessThan(0);
    const before = store().history.cursor;
    expect(restOnFloor(id)).toBe(true);
    expect(store().history.cursor).toBe(before + 1);
    expect(Math.abs(lowestPoint(project(), id))).toBeLessThanOrEqual(0.5);
    expect(project().objects[id]!.position.y).toBeGreaterThan(0);
    expect(restOnFloor(id)).toBe(false);
  });

  it('brings a raised upright object back to the floor', () => {
    const id = add('cabinet');
    setElevation(id, 800);
    expect(restOnFloor(id)).toBe(true);
    expect(project().objects[id]!.position.y).toBe(0);
  });
});
