import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkIntegrity, createEmptyProject, faceKey, type Project } from '@rp/schema';
import { addPreset, duplicateObjects, groupObjects } from '../objects/actions';
import { addLight } from '../lights/actions';
import { beginDrag } from '../plan2d/objectDrag';
import { buildItemRows } from '../objects/ItemsPanel';
import { drawWall } from './actions';
import { useDragStore } from './dragStore';
import { describeEntry } from './history';
import { formatHistoryRow } from './historyFormat';
import { useProjectStore } from './projectStore';
import { setFloorMaterial, setRoomWallsMaterial } from './surfaceMaterials';
import { DEFAULT_COMPARE_OPACITY, useUiStore } from './uiStore';
import {
  addVariant,
  compareAllRooms,
  deleteVariant,
  duplicateVariant,
  hiddenVariantKey,
  inActiveVariant,
  nextVariantName,
  pruneForVariants,
  renameVariant,
  setActiveVariant,
  startVariantGuard,
  viewOf,
} from './variants';
import { DEFAULT_HELPERS } from '@rp/geometry';

const store = () => useProjectStore.getState();
const project = () => store().project;
const ui = () => useUiStore.getState();
const lastEntry = () => store().history.entries.at(-1)!;
const roomId = () => Object.keys(project().rooms)[0]!;
const room = () => project().rooms[roomId()]!;
const designA = () => room().variantIds[0]!;
const objectsIn = (variantId: string, p: Project = project()) =>
  Object.values(p.objects).filter((o) => o.variantId === variantId);

function drawRoom(x0: number, w: number) {
  drawWall({ x: x0, y: 0 }, { x: x0 + w, y: 0 }, 100);
  drawWall({ x: x0 + w, y: 0 }, { x: x0 + w, y: 3600 }, 100);
  drawWall({ x: x0 + w, y: 3600 }, { x: x0, y: 3600 }, 100);
  drawWall({ x: x0, y: 3600 }, { x: x0, y: 0 }, 100);
}

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '', compare: {}, compareOpacity: DEFAULT_COMPARE_OPACITY });
  ui().clearSelection();
  drawRoom(0, 4100);
});

describe('nextVariantName', () => {
  it('takes the first free letter, then two letters after Z', () => {
    expect(nextVariantName([])).toBe('Design A');
    expect(nextVariantName(['Design A'])).toBe('Design B');
    expect(nextVariantName(['Design A', 'Design C'])).toBe('Design B');
    const az = Array.from({ length: 26 }, (_, i) => `Design ${String.fromCharCode(65 + i)}`);
    expect(nextVariantName(az)).toBe('Design AA');
    expect(nextVariantName([...az, 'Design AA'])).toBe('Design AB');
  });
});

describe('variant actions', () => {
  it('adds an empty design named by the next letter and makes it active, undoably', () => {
    const bed = addPreset('box', 1000, 1000)!;
    const id = addVariant(roomId())!;
    expect(project().variants[id]).toEqual({
      id,
      roomId: roomId(),
      name: 'Design B',
      faceMaterials: {},
    });
    expect(room().variantIds).toEqual([designA(), id]);
    expect(room().activeVariantId).toBe(id);
    expect(lastEntry().label).toBe('Add Design B');
    expect(objectsIn(id)).toEqual([]);
    // the bed stays in Design A
    expect(project().objects[bed]!.variantId).toBe(designA());
    expect(checkIntegrity(project())).toEqual([]);
    store().undo();
    expect(project().variants[id]).toBeUndefined();
    expect(room().variantIds).toHaveLength(1);
    expect(room().activeVariantId).toBe(designA());
  });

  it('places new objects and lamps into the active design', () => {
    const b = addVariant(roomId())!;
    const box = addPreset('box', 1000, 1000)!;
    const lamp = addLight('floor', 2000, 2000)!;
    expect(project().objects[box]!.variantId).toBe(b);
    expect(project().lights[lamp]!.variantId).toBe(b);
  });

  it('duplicates a design with its objects, parts, groups, lamps and materials under fresh ids', () => {
    const a = designA();
    const one = addPreset('cabinet', 1000, 1000)!;
    const two = addPreset('box', 2500, 1000)!;
    const group = groupObjects([one, two])!;
    const lamp = addLight('pendant', 2000, 2000)!;
    setFloorMaterial(roomId(), 'oak');
    setRoomWallsMaterial(roomId(), 'paint');
    const before = project();
    const copy = duplicateVariant(roomId(), a)!;
    const p = project();
    expect(lastEntry().label).toBe('Duplicate Design A');
    expect(p.variants[copy]!.name).toBe('Design B');
    expect(p.variants[copy]!.floorMaterialId).toBe('oak');
    expect(p.variants[copy]!.faceMaterials).toEqual(before.variants[a]!.faceMaterials);
    expect(Object.keys(p.variants[copy]!.faceMaterials).length).toBeGreaterThan(0);
    expect(room().activeVariantId).toBe(copy);

    const copies = objectsIn(copy);
    expect(copies).toHaveLength(3);
    const originals = new Set([one, two, group]);
    for (const o of copies) expect(originals.has(o.id)).toBe(false);
    const copiedGroup = copies.find((o) => o.childObjectIds)!;
    expect(copiedGroup.childObjectIds).toHaveLength(2);
    for (const cid of copiedGroup.childObjectIds!) {
      expect(originals.has(cid)).toBe(false);
      expect(p.objects[cid]!.groupId).toBe(copiedGroup.id);
    }
    // parts are copied with fresh ids and point at their copy
    const originalParts = new Set(Object.keys(before.parts));
    for (const o of copies) {
      for (const pid of o.partIds) {
        expect(originalParts.has(pid)).toBe(false);
        expect(p.parts[pid]!.objectId).toBe(o.id);
      }
    }
    expect(copies.find((o) => !o.childObjectIds && o.partIds.length > 1)!.partIds.length).toBe(
      before.objects[one]!.partIds.length,
    );
    // the originals are untouched
    expect(objectsIn(a)).toHaveLength(3);
    const lamps = Object.values(p.lights).filter((l) => l.variantId === copy);
    expect(lamps).toHaveLength(1);
    expect(lamps[0]!.id).not.toBe(lamp);
    expect(lamps[0]!.kind).toBe('pendant');
    expect(checkIntegrity(p)).toEqual([]);
    // one undo removes the whole copy
    store().undo();
    expect(project()).toEqual(before);
  });

  it('renames a design, refusing blanks and names the room already has', () => {
    const b = addVariant(roomId())!;
    expect(renameVariant(b, '  Cosy  ')).toBe(true);
    expect(project().variants[b]!.name).toBe('Cosy');
    expect(lastEntry().label).toBe('Rename design');
    expect(renameVariant(b, 'Cosy')).toBe(false);
    expect(renameVariant(b, '   ')).toBe(false);
    expect(ui().message).toBe('A design needs a name');
    expect(renameVariant(b, 'Design A')).toBe(false);
    expect(ui().message).toMatch(/already has a design "Design A"/);
    expect(renameVariant('nope', 'X')).toBe(false);
  });

  it('deletes a design with its objects, parts and lamps, and activates a neighbour', () => {
    const a = designA();
    addPreset('box', 1000, 1000);
    const b = addVariant(roomId())!;
    const box = addPreset('cabinet', 1000, 1000)!;
    const parts = project().objects[box]!.partIds;
    addLight('floor', 2000, 2000);
    expect(deleteVariant(roomId(), b)).toBe(true);
    expect(lastEntry().label).toBe('Delete Design B');
    expect(project().variants[b]).toBeUndefined();
    expect(project().objects[box]).toBeUndefined();
    for (const pid of parts) expect(project().parts[pid]).toBeUndefined();
    expect(Object.values(project().lights)).toHaveLength(0);
    expect(room().variantIds).toEqual([a]);
    expect(room().activeVariantId).toBe(a);
    expect(objectsIn(a)).toHaveLength(1);
    expect(checkIntegrity(project())).toEqual([]);
    store().undo();
    expect(project().objects[box]).toBeDefined();
    expect(room().activeVariantId).toBe(b);
  });

  it('keeps the active design when another one is deleted, and the next when the first goes', () => {
    const a = designA();
    const b = addVariant(roomId())!;
    const c = addVariant(roomId())!;
    expect(deleteVariant(roomId(), b)).toBe(true);
    expect(room().activeVariantId).toBe(c);
    setActiveVariant(roomId(), a);
    expect(deleteVariant(roomId(), a)).toBe(true);
    expect(room().activeVariantId).toBe(c);
  });

  it('never deletes the last design', () => {
    const entries = store().history.entries.length;
    expect(deleteVariant(roomId(), designA())).toBe(false);
    expect(ui().message).toBe('A room keeps at least one design');
    expect(store().history.entries.length).toBe(entries);
    expect(room().variantIds).toHaveLength(1);
    expect(deleteVariant(roomId(), 'nope')).toBe(false);
  });

  it('switches the active design as one undoable entry, and refuses unknown ones', () => {
    const a = designA();
    const b = addVariant(roomId())!;
    expect(setActiveVariant(roomId(), b)).toBe(false);
    expect(setActiveVariant(roomId(), a)).toBe(true);
    expect(lastEntry().label).toBe('Switch to Design A');
    expect(room().activeVariantId).toBe(a);
    store().undo();
    expect(room().activeVariantId).toBe(b);
    expect(setActiveVariant(roomId(), 'nope')).toBe(false);
    expect(setActiveVariant('nope', a)).toBe(false);
  });

  it('describes design edits on the room in the history', () => {
    const b = addVariant(roomId())!;
    const name = room().name;
    const live = { [roomId()]: name };
    expect(formatHistoryRow(lastEntry(), live).text).toBe(
      `${name} · Design ("Design A" → "Design B")`,
    );
    setActiveVariant(roomId(), designA());
    expect(formatHistoryRow(lastEntry(), live).text).toBe(
      `${name} · Design ("Design B" → "Design A")`,
    );
    renameVariant(b, 'Cosy');
    expect(formatHistoryRow(lastEntry(), live).text).toBe(`${name} · Design ("Design B" → "Cosy")`);
    addPreset('box', 1000, 1000);
    duplicateVariant(roomId(), designA());
    expect(lastEntry().targetKind).toBe('room');
    expect(formatHistoryRow(lastEntry(), live).text).toBe(
      `${name} · Design ("Design A" → "Design B")`,
    );
    // the neighbour before the deleted design becomes active
    deleteVariant(roomId(), room().activeVariantId);
    expect(formatHistoryRow(lastEntry(), live).text).toBe(`${name} · Design ("Design B" → "Cosy")`);
    // a plain material edit on the variant is not a design edit
    const e = describeEntry('p', 99, 'x', [], [], { before: project(), after: project() });
    expect(e.field).toBeNull();
  });
});

describe('visibility', () => {
  it('shows entities of the active design and of no room; ghosts the compared one', () => {
    const a = designA();
    const bed = addPreset('box', 1000, 1000)!;
    const b = addVariant(roomId())!;
    const desk = addPreset('box', 2000, 1000)!;
    const p = project();
    expect(inActiveVariant(p.rooms, p.objects[desk]!)).toBe(true);
    expect(inActiveVariant(p.rooms, p.objects[bed]!)).toBe(false);
    expect(inActiveVariant(p.rooms, {})).toBe(true);
    expect(inActiveVariant(p.rooms, { roomId: 'gone', variantId: 'x' })).toBe(true);
    expect(hiddenVariantKey(p.rooms, p.objects[desk])).toBeNull();
    expect(hiddenVariantKey(p.rooms, p.objects[bed])).toBe(`${roomId()}|${a}`);
    expect(viewOf(p.rooms, {}, p.objects[bed]!)).toBe('off');
    expect(viewOf(p.rooms, { [roomId()]: a }, p.objects[bed]!)).toBe('ghost');
    expect(viewOf(p.rooms, { [roomId()]: a }, p.objects[desk]!)).toBe('shown');
    expect(viewOf(p.rooms, { [roomId()]: b }, p.objects[bed]!)).toBe('off');
  });

  it('lists only the active designs in the Items panel', () => {
    const bed = addPreset('box', 1000, 1000)!;
    addVariant(roomId());
    const desk = addPreset('box', 2000, 1000)!;
    const rows = buildItemRows(project().objects, project().rooms, new Set());
    expect(rows.map((r) => r.id)).toEqual([desk]);
    setActiveVariant(roomId(), designA());
    expect(buildItemRows(project().objects, project().rooms, new Set()).map((r) => r.id)).toEqual([
      bed,
    ]);
  });

  it('does not snap to or collide with objects of another design', () => {
    const bed = addPreset('box', 1000, 1000)!;
    addVariant(roomId());
    const desk = addPreset('box', 3000, 1000)!;
    const s = store();
    const drag = beginDrag(s.project, s.derived, DEFAULT_HELPERS, [desk], desk, {
      x: 3000,
      y: 1000,
    })!;
    // straight onto the bed of Design A: no collision flag and no stacking on it
    drag.move({ x: 1000, y: 1000 }, false);
    const st = useDragStore.getState();
    expect(st.flags[desk]?.collides ?? false).toBe(false);
    expect(st.objectPositions[desk]!.y).toBe(0);
    drag.cancel();
    expect(project().objects[bed]).toBeDefined();
  });
});

describe('selection and compare guard', () => {
  let stop: () => void = () => undefined;
  beforeEach(() => {
    stop = startVariantGuard();
  });
  afterEach(() => stop());

  it('clears a selection that a design switch hides, also on undo', () => {
    const bed = addPreset('box', 1000, 1000)!;
    const lamp = addLight('floor', 2000, 2000)!;
    ui().select('object', [bed]);
    const b = addVariant(roomId())!;
    expect(ui().selection.kind).toBe('none');
    const desk = addPreset('box', 2000, 1000)!;
    ui().select('object', [desk]);
    store().undo(); // the desk goes
    store().undo(); // Design B is gone again, Design A is active
    expect(room().activeVariantId).toBe(designA());
    expect(ui().selection.kind).toBe('none');
    ui().select('light', [lamp]);
    store().redo(); // Design B is back and active
    expect(room().activeVariantId).toBe(b);
    expect(ui().selection.kind).toBe('none');
  });

  it('keeps the selected objects that stay visible', () => {
    const bed = addPreset('box', 1000, 1000)!;
    drawRoom(5000, 3000);
    const other = Object.keys(project().rooms).find((id) => id !== roomId())!;
    const chair = addPreset('box', 6000, 1000)!;
    expect(project().objects[chair]!.roomId).toBe(other);
    ui().select('object', [bed, chair]);
    addVariant(roomId());
    expect(ui().selection.ids).toEqual([chair]);
  });

  it('drops compare choices that became active or were deleted', () => {
    const a = designA();
    const b = addVariant(roomId())!;
    ui().setCompare(roomId(), a);
    expect(ui().compare).toEqual({ [roomId()]: a });
    setActiveVariant(roomId(), a);
    expect(ui().compare).toEqual({});
    ui().setCompare(roomId(), b);
    deleteVariant(roomId(), b);
    expect(ui().compare).toEqual({});
  });

  it('compare state is never saved or recorded', () => {
    const a = designA();
    addVariant(roomId());
    const entries = store().history.entries.length;
    const doc = project();
    ui().setCompare(roomId(), a);
    ui().setCompareOpacity(30);
    expect(store().history.entries.length).toBe(entries);
    expect(project()).toBe(doc);
  });
});

describe('compare settings', () => {
  it('clamps and rounds the opacity, default 50', () => {
    expect(ui().compareOpacity).toBe(50);
    ui().setCompareOpacity(140);
    expect(ui().compareOpacity).toBe(100);
    ui().setCompareOpacity(-3);
    expect(ui().compareOpacity).toBe(0);
    ui().setCompareOpacity(33.6);
    expect(ui().compareOpacity).toBe(34);
    ui().setCompareOpacity(Number.NaN);
    expect(ui().compareOpacity).toBe(34);
  });

  it('compares the same-named design in every room that has one', () => {
    drawRoom(5000, 3000);
    const [r1, r2] = Object.keys(project().rooms) as [string, string];
    const b1 = addVariant(r1)!;
    const b2 = addVariant(r2)!;
    setActiveVariant(r1, project().rooms[r1]!.variantIds[0]!);
    setActiveVariant(r2, project().rooms[r2]!.variantIds[0]!);
    expect(compareAllRooms('Design B')).toBe(2);
    expect(ui().compare).toEqual({ [r1]: b1, [r2]: b2 });
    expect(compareAllRooms('Nothing')).toBe(0);
    expect(ui().compare).toEqual({});
  });

  it('prunes nothing when nothing points at a stale design', () => {
    const a = designA();
    addVariant(roomId());
    ui().setCompare(roomId(), a);
    pruneForVariants(project());
    expect(ui().compare).toEqual({ [roomId()]: a });
  });
});

describe('integrity and materials of designs', () => {
  it('keeps each design with its own floor and face materials', () => {
    const a = designA();
    setFloorMaterial(roomId(), 'oak');
    const b = addVariant(roomId())!;
    setFloorMaterial(roomId(), 'tile');
    expect(project().variants[a]!.floorMaterialId).toBe('oak');
    expect(project().variants[b]!.floorMaterialId).toBe('tile');
    const wall = room().wallIds[0]!;
    expect(project().variants[b]!.faceMaterials[faceKey(wall, 'left')]).toBeUndefined();
    expect(checkIntegrity(project())).toEqual([]);
  });

  it('duplicates objects kept by duplicateObjects in the same design', () => {
    const bed = addPreset('box', 1000, 1000)!;
    const [copy] = duplicateObjects([bed]);
    expect(project().objects[copy!]!.variantId).toBe(designA());
  });
});
