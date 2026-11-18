import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CEILING_MM } from '@rp/geometry';
import { PRESET_KELVIN, createEmptyProject, parseProject, type Id } from '@rp/schema';
import { addPreset } from '../objects/actions';
import { addCeilingRect, deleteWalls, drawWall } from '../store/actions';
import { formatHistoryRow } from '../store/historyFormat';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import {
  addLight,
  deleteLights,
  moveLights,
  placeLights,
  rotateLights,
  setDateTime,
  setLightBeamAngle,
  setLightBrightness,
  setLightKelvin,
  setLightOn,
  setLightPreset,
  setLightYaw,
  setMood,
  setSite,
  updateLight,
} from './actions';
import { LIGHT_KIND_LABEL } from './kinds';

const store = () => useProjectStore.getState();
const project = () => store().project;

function room() {
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
}

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
  useDragStore.getState().clear();
  room();
});

const roomId = () => Object.keys(project().rooms)[0]!;
const add = (kind: Parameters<typeof addLight>[0], x = 2000, z = 1800): Id => addLight(kind, x, z)!;
/** Adds a lamp and returns it as stored. */
const lamp = (kind: Parameters<typeof addLight>[0], x = 2000, z = 1800) => {
  const id = addLight(kind, x, z)!;
  return project().lights[id]!;
};

describe('adding a lamp', () => {
  it('needs a room first and says so', () => {
    store().loadProject(createEmptyProject('Empty'));
    expect(addLight('ceiling', 100, 100)).toBeNull();
    expect(useUiStore.getState().message).toMatch(/Draw a room first/);
    expect(Object.keys(project().lights)).toHaveLength(0);
  });

  it('stores a warm lamp that is on, in the room and variant under the point', () => {
    const id = add('table');
    const l = project().lights[id]!;
    expect(l).toMatchObject({
      kind: 'table',
      on: true,
      preset: 'warm',
      kelvin: PRESET_KELVIN.warm,
      roomId: roomId(),
      position: { x: 2000, z: 1800 },
    });
    expect(l.variantId).toBe(project().rooms[roomId()]!.activeVariantId);
    expect(l.beamAngle).toBeUndefined();
    expect(() => parseProject(JSON.parse(JSON.stringify(project())))).not.toThrow();
  });

  it('gives only a spot and a pendant a beam angle', () => {
    expect(lamp('spot').beamAngle).toBe(45);
    expect(lamp('pendant').beamAngle).toBe(90);
    for (const k of ['ceiling', 'wall', 'floor', 'table', 'strip'] as const)
      expect(lamp(k).beamAngle).toBeUndefined();
  });

  it('leaves a lamp outside every room roomless', () => {
    const id = add('floor', 9000, 9000);
    const l = project().lights[id]!;
    expect(l.roomId).toBeUndefined();
    expect('roomId' in l).toBe(false);
    expect('variantId' in l).toBe(false);
  });

  it('is one history row that reads "<kind> · Added", and undo and redo restore it', () => {
    const id = add('ceiling');
    const entry = store().history.entries.at(-1)!;
    expect(entry).toMatchObject({ targetKind: 'light', targetId: id, field: null });
    expect(formatHistoryRow(entry, { [id]: LIGHT_KIND_LABEL.ceiling }).text).toBe(
      'Ceiling lamp · Added',
    );
    store().undo();
    expect(project().lights[id]).toBeUndefined();
    store().redo();
    expect(project().lights[id]!.kind).toBe('ceiling');
  });
});

describe('where a lamp goes', () => {
  it('hangs a ceiling lamp from the ceiling section over it', () => {
    expect(lamp('ceiling').position.y).toBe(DEFAULT_CEILING_MM - 50);
    expect(lamp('pendant').position.y).toBe(DEFAULT_CEILING_MM - 600);
    expect(lamp('spot').position.y).toBe(DEFAULT_CEILING_MM - 30);
    expect(lamp('strip').position.y).toBe(DEFAULT_CEILING_MM - 30);
  });

  it('follows a lower step of the ceiling', () => {
    addCeilingRect({ x: 1000, y: 1000 }, { x: 3000, y: 3000 }, 2400);
    expect(lamp('ceiling', 2000, 2000).position.y).toBe(2350);
    expect(lamp('ceiling', 500, 500).position.y).toBe(DEFAULT_CEILING_MM - 50);
  });

  it('stands a floor lamp on the floor, or on top of the object under it', () => {
    expect(lamp('floor', 600, 600).position.y).toBe(0);
    const cab = addPreset('cabinet', 2000, 1800)!;
    const top = project().objects[cab]!.position.y + 720;
    expect(lamp('table', 2000, 1800).position.y).toBe(top);
    // beside the cabinet it is back on the floor
    expect(lamp('table', 2800, 1800).position.y).toBe(0);
  });

  it('pushes a wall lamp flush against the nearest inner wall face, facing into the room', () => {
    // left wall inner face is at x = 50
    const left = lamp('wall', 300, 1800);
    expect(left.position).toEqual({ x: 110, y: 1700, z: 1800 });
    expect(left.yaw).toBe(90);
    // top wall inner face is at y = 50, so the lamp faces down the plan (yaw 0)
    const top = lamp('wall', 2000, 300);
    expect(top.position).toEqual({ x: 2000, y: 1700, z: 110 });
    expect(top.yaw).toBe(0);
    // right wall inner face at x = 4050 faces left
    const right = lamp('wall', 3800, 1800);
    expect(right.position.x).toBe(3990);
    expect(right.yaw).toBe(270);
    // bottom wall inner face at y = 3550 faces up
    const bottom = lamp('wall', 2000, 3300);
    expect(bottom.position.z).toBe(3490);
    expect(bottom.yaw).toBe(180);
  });

  it('leaves a wall lamp where it is when no wall is within reach', () => {
    const l = lamp('wall', 2000, 1800);
    expect(l.position).toEqual({ x: 2000, y: 1700, z: 1800 });
    expect(l.yaw).toBe(0);
  });
});

describe('moving, nudging, turning', () => {
  it('writes the final poses of a drag in one commit', () => {
    const a = add('ceiling', 1000, 1000);
    const b = add('floor', 2000, 2000);
    const rows = store().history.entries.length;
    expect(
      placeLights({
        [a]: { position: { x: 1500, y: 2650, z: 1000 }, roomId: roomId() },
        [b]: { position: { x: 2500, y: 0, z: 2000 } },
      }),
    ).toBe(true);
    expect(store().history.entries.length).toBe(rows + 1);
    expect(project().lights[a]!.position.x).toBe(1500);
    // no room in the pose: the stored room is deleted, not set to undefined
    expect('roomId' in project().lights[b]!).toBe(false);
    store().undo();
    expect(project().lights[a]!.position.x).toBe(1000);
    expect(project().lights[b]!.roomId).toBe(roomId());
  });

  it('ignores a pose for a lamp that is gone', () => {
    expect(placeLights({ nope: { position: { x: 0, y: 0, z: 0 } } })).toBe(false);
  });

  it('nudges by an offset and places the lamp again there', () => {
    const id = add('ceiling', 2000, 1800);
    expect(moveLights([id], { x: 100, z: -10 })).toBe(true);
    expect(project().lights[id]!.position).toMatchObject({ x: 2100, z: 1790 });
    const entry = store().history.entries.at(-1)!;
    expect(entry.field).toBe('position');
    expect(formatHistoryRow(entry, { [id]: 'Ceiling lamp' }).text).toBe(
      'Ceiling lamp · moved 10 cm',
    );
  });

  it('turns wall lamps and strips only, wrapping to [0, 360)', () => {
    const strip = add('strip');
    const wall = add('wall', 2000, 1800);
    const ceiling = add('ceiling');
    expect(rotateLights([strip, wall, ceiling], -15)).toBe(true);
    expect(project().lights[strip]!.yaw).toBe(345);
    expect(project().lights[wall]!.yaw).toBe(345);
    expect(project().lights[ceiling]!.yaw).toBeUndefined();
    expect(rotateLights([ceiling], 15)).toBe(false);
    setLightYaw(strip, 725);
    expect(project().lights[strip]!.yaw).toBe(5);
  });
});

describe('editing a lamp', () => {
  it('switches on and off, one row each with a readable label', () => {
    const id = add('ceiling');
    expect(setLightOn(id, false)).toBe(true);
    expect(project().lights[id]!.on).toBe(false);
    const entry = store().history.entries.at(-1)!;
    expect(entry.label).toBe('Switch lamp off');
    expect(formatHistoryRow(entry, { [id]: 'Ceiling lamp' }).text).toBe(
      'Ceiling lamp · Power (On → Off)',
    );
    store().undo();
    expect(project().lights[id]!.on).toBe(true);
    store().redo();
    expect(project().lights[id]!.on).toBe(false);
  });

  it('does not record an edit that changes nothing', () => {
    const id = add('ceiling');
    const rows = store().history.entries.length;
    expect(setLightOn(id, true)).toBe(false);
    expect(setLightKelvin(id, PRESET_KELVIN.warm)).toBe(true); // preset warm -> custom
    expect(setLightPreset(id, 'warm')).toBe(true);
    expect(store().history.entries.length).toBe(rows + 2);
  });

  it('sets a named preset together with its temperature', () => {
    const id = add('ceiling');
    setLightPreset(id, 'coolDay');
    expect(project().lights[id]).toMatchObject({ preset: 'coolDay', kelvin: 6500 });
    setLightPreset(id, 'moon');
    expect(project().lights[id]).toMatchObject({ preset: 'moon', kelvin: 4100 });
    expect(formatHistoryRow(store().history.entries.at(-1)!, { [id]: 'Ceiling lamp' }).text).toBe(
      'Ceiling lamp · Colour (Cool day (6500 K) → Moon (4100 K, bluish))',
    );
  });

  it('makes the preset Custom when the temperature is picked, within 1800 to 10000', () => {
    const id = add('ceiling');
    setLightKelvin(id, 3500);
    expect(project().lights[id]).toMatchObject({ preset: 'custom', kelvin: 3500 });
    setLightKelvin(id, 99999);
    expect(project().lights[id]!.kelvin).toBe(10000);
    setLightKelvin(id, 5);
    expect(project().lights[id]!.kelvin).toBe(1800);
    // Custom keeps the current temperature
    setLightPreset(id, 'custom');
    expect(project().lights[id]).toMatchObject({ preset: 'custom', kelvin: 1800 });
  });

  it('clamps the brightness to 0..1 and rounds to a percent', () => {
    const id = add('ceiling');
    setLightBrightness(id, 0.456);
    expect(project().lights[id]!.brightness).toBe(0.46);
    setLightBrightness(id, 4);
    expect(project().lights[id]!.brightness).toBe(1);
    setLightBrightness(id, -1);
    expect(project().lights[id]!.brightness).toBe(0);
    expect(formatHistoryRow(store().history.entries.at(-1)!, { [id]: 'Ceiling lamp' }).text).toBe(
      'Ceiling lamp · Brightness (100% → 0%)',
    );
  });

  it('keeps the beam angle to 10..120 and to a spot or a pendant', () => {
    const spot = add('spot');
    const ceiling = add('ceiling');
    expect(setLightBeamAngle(ceiling, 60)).toBe(false);
    expect(setLightBeamAngle(spot, 500)).toBe(true);
    expect(project().lights[spot]!.beamAngle).toBe(120);
    setLightBeamAngle(spot, 1);
    expect(project().lights[spot]!.beamAngle).toBe(10);
  });

  it('deletes an optional field instead of storing undefined', () => {
    const spot = add('spot');
    updateLight(spot, { beamAngle: undefined });
    expect('beamAngle' in project().lights[spot]!).toBe(false);
    expect(updateLight('nope', { on: false })).toBe(false);
  });

  it('keeps every edited lamp valid for the schema', () => {
    const id = add('spot');
    setLightPreset(id, 'moon');
    setLightBrightness(id, 0.3);
    setLightBeamAngle(id, 33);
    expect(() => parseProject(JSON.parse(JSON.stringify(project())))).not.toThrow();
  });
});

describe('deleting', () => {
  it('deletes lamps in one commit and undo brings them back', () => {
    const a = add('ceiling');
    const b = add('table');
    const rows = store().history.entries.length;
    expect(deleteLights([a, b, 'nope'])).toBe(true);
    expect(store().history.entries.length).toBe(rows + 1);
    expect(Object.keys(project().lights)).toHaveLength(0);
    expect(formatHistoryRow(store().history.entries.at(-1)!, {}).text).toBe(
      'Ceiling lamp · Deleted',
    );
    store().undo();
    expect(Object.keys(project().lights).sort()).toEqual([a, b].sort());
    expect(deleteLights(['nope'])).toBe(false);
  });

  it('removes the lamps of a room that goes away, and keeps roomless ones', () => {
    const inside = add('ceiling');
    const outside = add('floor', 9000, 9000);
    const wallId = Object.keys(project().walls)[0]!;
    deleteWalls([wallId]);
    expect(Object.keys(project().rooms)).toHaveLength(0);
    expect(project().lights[inside]).toBeUndefined();
    expect(project().lights[outside]).toBeDefined();
    store().undo();
    expect(project().lights[inside]).toBeDefined();
  });
});

describe('site, time and mood', () => {
  it('commits the mood once, and nothing when it is unchanged', () => {
    const rows = store().history.entries.length;
    expect(setMood('day')).toBe(false);
    expect(setMood('night')).toBe(true);
    expect(project().environment.mood).toBe('night');
    expect(store().history.entries.length).toBe(rows + 1);
    expect(store().history.entries.at(-1)!.label).toBe('Set mood');
    store().undo();
    expect(project().environment.mood).toBe('day');
  });

  it('commits a new date and time as one history row', () => {
    const rows = store().history.entries.length;
    setDateTime('2026-03-20T01:00:00.000Z');
    expect(project().site.dateTime).toBe('2026-03-20T01:00:00.000Z');
    expect(store().history.entries.length).toBe(rows + 1);
    const entry = store().history.entries.at(-1)!;
    expect(entry).toMatchObject({ targetKind: 'project', targetId: null, field: 'dateTime' });
    store().undo();
    expect(project().site.dateTime).not.toBe('2026-03-20T01:00:00.000Z');
  });

  it('keeps the site clock reading when the place changes', () => {
    setDateTime('2026-03-20T01:00:00.000Z'); // 08:00 in Bangkok (UTC+7)
    expect(setSite({ lat: 51.5074, lng: -0.1278 })).toBe(true);
    // 08:00 in London (UTC+0)
    expect(project().site).toMatchObject({ lat: 51.5074, lng: -0.1278 });
    expect(project().site.dateTime).toBe('2026-03-20T08:00:00.000Z');
    expect(store().history.entries.at(-1)!.label).toBe('Change site');
  });

  it('changes the north angle without moving the instant', () => {
    setDateTime('2026-03-20T01:00:00.000Z');
    setSite({ northDeg: 90.4 });
    expect(project().site.northDeg).toBe(90);
    expect(project().site.dateTime).toBe('2026-03-20T01:00:00.000Z');
  });

  it('refuses an out-of-range place with a message', () => {
    const before = project().site;
    expect(setSite({ lat: 95 })).toBe(false);
    expect(setSite({ lng: -200 })).toBe(false);
    expect(setSite({ northDeg: 400 })).toBe(false);
    expect(setSite({ lat: Number.NaN })).toBe(false);
    expect(project().site).toEqual(before);
    expect(useUiStore.getState().message).toMatch(/Latitude/);
  });
});
