import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as geometry from '@rp/geometry';
import { createEmptyProject, type Id } from '@rp/schema';
import {
  addCeilingRect,
  addOpening,
  deleteWalls,
  drawWall,
  moveWall,
  renameRoom,
  setCeilingHeight,
  setTrimDimension,
  setWallCentreLength,
  setWallGrow,
  setWallInnerLength,
  setWallThickness,
  setWallTrim,
  updateOpening,
} from './actions';
import {
  addLight,
  setDateTime,
  setEnvLight,
  setLightKelvin,
  setMood,
  setSite,
} from '../lights/actions';
import { describeEntry } from './history';
import { formatHistoryRow } from './historyFormat';
import { useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';
import {
  addPreset,
  deleteObjects,
  groupObjects,
  moveObjects,
  resizeObject,
  rotateObjects,
  setElevation,
  setLean,
  sizeOfObject,
  updateObject,
} from '../objects/actions';

const store = () => useProjectStore.getState();
const last = () => store().history.entries.at(-1)!;

function drawRect(w: number, d: number, x = 0, y = 0, t = 100) {
  drawWall({ x, y }, { x: x + w, y }, t);
  drawWall({ x: x + w, y }, { x: x + w, y: y + d }, t);
  drawWall({ x: x + w, y: y + d }, { x, y: y + d }, t);
  drawWall({ x, y: y + d }, { x, y }, t);
}

const topWall = (): Id =>
  Object.values(store().project.walls).find((w) => {
    const a = store().project.nodes[w.startNodeId]!.pos;
    const b = store().project.nodes[w.endNodeId]!.pos;
    return a.y === 0 && b.y === 0;
  })!.id;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
});

describe('describeEntry on walls', () => {
  it('names a drawn wall', () => {
    drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    const e = last();
    expect(e).toMatchObject({ targetKind: 'wall', field: null, targetName: 'Wall' });
    expect(e.before).toBeNull();
    expect(e.after).not.toBeNull();
  });

  it('records the inner length before and after for Change wall length', () => {
    drawRect(4100, 3600);
    const id = topWall();
    const room = Object.values(store().project.rooms)[0]!;
    expect(setWallInnerLength(id, room.id, 4500)).toBe(true);
    const e = last();
    expect(e.label).toBe('Change wall length');
    expect(e).toMatchObject({ targetKind: 'wall', field: 'length', before: 4000, after: 4500 });
    expect(e.targetId).toBeTruthy();
    expect(e.targetName).toBe(`Wall (${room.name})`);
  });

  it('records the centre-line length in centre mode, and says so on the entry', () => {
    drawRect(4100, 3600);
    const id = topWall();
    useUiStore.getState().setLengthMode('centre');
    try {
      expect(setWallCentreLength(id, 4500)).toBe(true);
    } finally {
      useUiStore.getState().setLengthMode('inner');
    }
    expect(last()).toMatchObject({
      label: 'Change wall length',
      field: 'length',
      lengthMode: 'centre',
      before: 4100,
      after: 4500,
    });
    // Room face mode entries carry no mode.
    const room = Object.values(store().project.rooms)[0]!;
    setWallInnerLength(id, room.id, 4000);
    expect(last()).toMatchObject({ field: 'length', before: 4400, after: 4000 });
    expect('lengthMode' in last()).toBe(false);
  });

  it('reads inner lengths from derived without detecting rooms again', () => {
    drawRect(4100, 3600);
    const id = topWall();
    const room = Object.values(store().project.rooms)[0]!;
    const before = store().project;
    const derivedBefore = store().derived;
    setWallInnerLength(id, room.id, 4500);
    const e = last();
    const spy = vi.spyOn(geometry, 'detectRooms');
    const again = describeEntry(before.id, 9, e.label, e.patches, e.inverse, {
      before,
      after: store().project,
      derivedBefore,
      derivedAfter: store().derived,
    });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(again).toMatchObject({ field: 'length', before: 4000, after: 4500 });
  });

  it('records thickness', () => {
    drawRect(4100, 3600);
    const id = topWall();
    expect(setWallThickness(id, 120)).toBe(true);
    expect(last()).toMatchObject({
      targetKind: 'wall',
      targetId: id,
      field: 'thickness',
      before: 100,
      after: 120,
    });
  });

  it('records the grow side and trim sizes', () => {
    drawRect(4100, 3600);
    const id = topWall();
    setWallGrow(id, 'left');
    expect(last()).toMatchObject({ targetId: id, field: 'grow', before: null, after: 'left' });
    setWallTrim(id, 'left', 'skirting', { height: 80, depth: 10 });
    setTrimDimension(id, 'left', 'skirting', 'height', 100);
    expect(last()).toMatchObject({ field: 'faces.left.skirting.height', before: 80, after: 100 });
    setTrimDimension(id, 'left', 'skirting', 'depth', 15);
    expect(last()).toMatchObject({ field: 'faces.left.skirting.depth', before: 10, after: 15 });
  });

  it('describes Move wall by the length that changed most', () => {
    drawRect(4100, 3600);
    const id = topWall();
    expect(moveWall(id, 200)).toBe(true);
    const e = last();
    expect(e.targetKind).toBe('wall');
    expect(e.field).toBe('length');
    expect(Math.abs((e.after as number) - (e.before as number))).toBe(200);
  });

  it('describes a deleted wall by its recorded name', () => {
    drawRect(4100, 3600);
    const id = topWall();
    deleteWalls([id]);
    const e = last();
    expect(e).toMatchObject({ targetKind: 'wall', targetId: id, field: null });
    expect(e.before).not.toBeNull();
    expect(e.after).toBeNull();
    expect(e.targetName).toMatch(/^Wall/);
  });
});

describe('describeEntry on objects', () => {
  const setup = () => {
    drawRect(5000, 4000);
    const id = addPreset('cabinet', 2000, 2000)!;
    return id;
  };

  it('records an add', () => {
    const id = setup();
    expect(last()).toMatchObject({
      targetKind: 'object',
      targetId: id,
      field: null,
      targetName: store().project.objects[id]!.name,
    });
    expect(last().before).toBeNull();
  });

  it('records a move as a position pair', () => {
    const id = setup();
    moveObjects([id], { x: 300, z: 400 });
    const e = last();
    expect(e).toMatchObject({ targetKind: 'object', targetId: id, field: 'position' });
    expect(e.before).toEqual({ x: 2000, y: 0, z: 2000 });
    expect(e.after).toEqual({ x: 2300, y: 0, z: 2400 });
  });

  it('records elevation on its own', () => {
    const id = setup();
    setElevation(id, 500);
    expect(last()).toMatchObject({ targetId: id, field: 'position.y', before: 0, after: 500 });
  });

  it('records a swivel and a lean', () => {
    const id = setup();
    rotateObjects([id], 90);
    expect(last()).toMatchObject({ field: 'rotation.y', before: 0, after: 90 });
    setLean(id, 'x', 15);
    expect(last()).toMatchObject({ targetId: id, field: 'rotation.x', before: 0, after: 15 });
    setLean(id, 'z', -10);
    expect(last()).toMatchObject({ field: 'rotation.z', before: 0, after: -10 });
  });

  it('records a resize through its parts as the object width', () => {
    const id = setup();
    const was = sizeOfObject(store().project, id);
    const w = was.w + 100;
    expect(resizeObject(id, { ...was, w })).toBe(true);
    const e = last();
    expect(e).toMatchObject({ targetKind: 'object', targetId: id, field: 'width', after: w });
    expect(e.before).toBe(was.w);
  });

  it('records a rename, locked and hidden', () => {
    const id = setup();
    updateObject(id, { name: 'Pantry' });
    expect(last()).toMatchObject({ field: 'name', after: 'Pantry', targetName: 'Pantry' });
    updateObject(id, { locked: true });
    expect(last()).toMatchObject({ field: 'locked', before: false, after: true });
    updateObject(id, { hidden: true });
    expect(last()).toMatchObject({ field: 'hidden', before: false, after: true });
  });

  it('records a delete and a group without a field', () => {
    const id = setup();
    const other = addPreset('box', 1000, 1000)!;
    const g = groupObjects([id, other])!;
    expect(last()).toMatchObject({ targetKind: 'object', field: null });
    expect(g).toBeTruthy();
    deleteObjects([other]);
    expect(last()).toMatchObject({ targetKind: 'object', field: null });
  });
});

describe('describeEntry on openings, ceilings and rooms', () => {
  it('records an opening width and names it by kind', () => {
    drawRect(5000, 4000);
    const wall = topWall();
    const id = addOpening(wall, 2000, 'swingDoor', 'left')!;
    expect(last()).toMatchObject({ targetKind: 'opening', targetId: id, targetName: 'Swing door' });
    const before = store().project.openings[id]!.width;
    expect(updateOpening(id, { width: before + 100 })).toBe(true);
    expect(last()).toMatchObject({
      targetKind: 'opening',
      targetId: id,
      field: 'width',
      before,
      after: before + 100,
      targetName: 'Swing door',
    });
    updateOpening(id, { offset: store().project.openings[id]!.offset + 50 });
    expect(last().field).toBe('offset');
  });

  it('records a window opacity as an edit from 0 to its value', () => {
    drawRect(5000, 4000);
    const id = addOpening(topWall(), 2000, 'fixedWindow', 'left')!;
    expect(updateOpening(id, { opacity: 40 })).toBe(true);
    expect(last()).toMatchObject({ targetKind: 'opening', field: 'opacity', before: 0, after: 40 });
    expect(updateOpening(id, { opacity: 0 })).toBe(true);
    expect(last()).toMatchObject({ field: 'opacity', before: 40, after: 0 });
  });

  it('records a ceiling height', () => {
    drawRect(5000, 4000);
    addCeilingRect({ x: 0, y: 0 }, { x: 5000, y: 4000 }, 2700);
    const id = Object.keys(store().project.ceilings)[0]!;
    expect(setCeilingHeight(id, 2900)).toBe(true);
    const e = last();
    expect(e).toMatchObject({ targetKind: 'ceiling', targetId: id, field: 'height' });
    expect([e.before, e.after]).toEqual([2700, 2900]);
    expect(e.targetName).toMatch(/^Ceiling/);
  });

  it('records a room rename', () => {
    drawRect(5000, 4000);
    const id = Object.keys(store().project.rooms)[0]!;
    renameRoom(id, 'Kitchen');
    expect(last()).toMatchObject({
      targetKind: 'room',
      targetId: id,
      field: 'name',
      after: 'Kitchen',
      targetName: 'Kitchen',
    });
  });
});

describe('describeEntry on lights and the sky', () => {
  it('names a new lamp, then records field edits', () => {
    drawRect(5000, 4000);
    const id = addLight('spot', 2000, 2000)!;
    expect(last()).toMatchObject({ targetKind: 'light', targetId: id });
    expect(setLightKelvin(id, 3000)).toBe(true);
    expect(last()).toMatchObject({
      targetKind: 'light',
      targetId: id,
      field: 'preset',
      before: 'warm',
      after: 'custom',
    });
  });

  it('records mood and site as project-level rows with no target id', () => {
    setMood('night');
    expect(last()).toMatchObject({ targetKind: 'project', targetId: null, field: 'mood' });
    setSite({ lat: 51.5, lng: -0.1 });
    expect(last()).toMatchObject({ targetKind: 'project', targetId: null });
    expect(last().field).toMatch(/^site\.|lat|lng/);
    setDateTime('2026-06-21T05:00:00.000Z');
    expect(last().targetId).toBeNull();
  });

  it('records the environment light as a project-level row, and prints its label', () => {
    setEnvLight(true);
    expect(last()).toMatchObject({
      targetKind: 'project',
      targetId: null,
      field: 'envLight',
      before: null,
      after: true,
      label: 'Set environment light',
    });
    setEnvLight(false);
    expect(last()).toMatchObject({ field: 'envLight', before: true, after: false });
    // a project-level row has no name, so the history menu shows the action label
    expect(formatHistoryRow(last(), {}).text).toBe('Set environment light');
    store().undo();
    expect(store().project.environment.envLight).toBe(true);
    store().undo();
    expect('envLight' in store().project.environment).toBe(false);
  });
});

describe('describeEntry fallback', () => {
  it('keeps the first-patch description when nothing smarter applies', () => {
    const p = store().project;
    const e = describeEntry(
      p.id,
      1,
      'Rename project',
      [{ op: 'replace', path: ['name'], value: 'B' }],
      [{ op: 'replace', path: ['name'], value: 'Test' }],
      { before: p, after: { ...p, name: 'B' } },
    );
    expect(e).toMatchObject({ targetKind: 'project', targetId: null, field: null });
    expect('targetName' in e).toBe(false);
  });
});
