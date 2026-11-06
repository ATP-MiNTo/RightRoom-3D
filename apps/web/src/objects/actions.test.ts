import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, type Id, type LibraryItem } from '@rp/schema';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import {
  addPreset,
  alignObjects,
  deleteObjects,
  duplicateObjects,
  groupObjects,
  makeLibraryItem,
  mirrorObject,
  moveObjects,
  partsOf,
  placeLibraryItem,
  placeObjects,
  propagateLibraryItem,
  resizeObject,
  rotateObjects,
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

  it('mirrors a cabinet by flipping its part positions', () => {
    const id = add('cabinet');
    const before = partsOf(project(), id).map((p) => p.position.x);
    mirrorObject(id);
    expect(partsOf(project(), id).map((p) => p.position.x)).toEqual(before.map((x) => 0 - x));
    expect(project().objects[id]!.mirrorX).toBe(true);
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
    expect(syncLinkedItems([])).toBe(0);
  });

  it('refuses to place when the project has no room', () => {
    const { item } = withLibrary();
    store().loadProject(createEmptyProject('Empty'));
    expect(placeLibraryItem(item, 1000, 1000, 'linked')).toBeNull();
  });
});
