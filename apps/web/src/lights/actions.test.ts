import { beforeEach, describe, expect, it } from 'vitest';
import { fromSiteClock, siteClock } from '@rp/geometry';
import { DEFAULT_CEILING_MM } from '@rp/geometry';
import { LAMP_LUMENS, PRESET_KELVIN, createEmptyProject, parseProject, type Id } from '@rp/schema';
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
  setLightLength,
  setLightLumens,
  setLightPosition,
  setLightTilt,
  snapLightToCeiling,
  setLightKelvin,
  setLightOn,
  setLightPreset,
  setLightYaw,
  setEnvLight,
  setMood,
  setMoodPreset,
  setSite,
  updateLight,
} from './actions';
import { LIGHT_KIND_LABEL } from './kinds';
import { buildPlaceEnv, ceilingHeightAt, poseFor } from './placement';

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

  it('starts each kind at its default lumens: 1600, 800, 600, 1000, 450, 500, 800', () => {
    const lm = Object.fromEntries(
      (['ceiling', 'pendant', 'wall', 'floor', 'table', 'spot', 'strip'] as const).map((k) => [
        k,
        lamp(k).lumens,
      ]),
    );
    expect(lm).toEqual({
      ceiling: 1600,
      pendant: 800,
      wall: 600,
      floor: 1000,
      table: 450,
      spot: 500,
      strip: 800,
    });
    expect(lm).toEqual(LAMP_LUMENS);
    expect('brightness' in lamp('ceiling')).toBe(false);
    for (const k of ['ceiling', 'pendant', 'wall', 'floor', 'table'] as const) {
      expect('tilt' in lamp(k)).toBe(false);
      expect('length' in lamp(k)).toBe(false);
    }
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

  it('turns every kind, wrapping to [0, 360)', () => {
    const strip = add('strip');
    const wall = add('wall', 2000, 1800);
    const ceiling = add('ceiling');
    const spot = add('spot');
    expect(rotateLights([strip, wall, ceiling, spot], -15)).toBe(true);
    for (const id of [strip, wall, ceiling, spot]) expect(project().lights[id]!.yaw).toBe(345);
    expect(rotateLights([ceiling], 30)).toBe(true);
    expect(project().lights[ceiling]!.yaw).toBe(15);
    expect(rotateLights(['nope'], 15)).toBe(false);
    setLightYaw(strip, 725);
    expect(project().lights[strip]!.yaw).toBe(5);
  });

  it('keeps the yaw of every kind when it is placed again, and drops a zero yaw of the others', () => {
    const floor = add('floor', 1000, 1000);
    setLightYaw(floor, 90);
    moveLights([floor], { x: 100, z: 0 });
    expect(project().lights[floor]!.yaw).toBe(90);
    setLightYaw(floor, 0);
    moveLights([floor], { x: 100, z: 0 });
    expect('yaw' in project().lights[floor]!).toBe(false);
  });
});

describe('setting a lamp by numbers', () => {
  it('moves X and Y and places the lamp again there, in one row', () => {
    const id = add('ceiling', 1000, 1000);
    const rows = store().history.entries.length;
    expect(setLightPosition(id, { x: 2500 })).toBe(true);
    expect(project().lights[id]!.position).toMatchObject({ x: 2500, z: 1000 });
    expect(setLightPosition(id, { z: 2200 })).toBe(true);
    expect(project().lights[id]!.position).toMatchObject({ x: 2500, z: 2200 });
    expect(store().history.entries.length).toBe(rows + 2);
    expect(setLightPosition('nope', { x: 1 })).toBe(false);
  });

  it('takes the ceiling height again when X and Y move, but keeps a typed height', () => {
    addCeilingRect({ x: 1000, y: 1000 }, { x: 3000, y: 3000 }, 2400);
    const id = add('ceiling', 500, 500);
    expect(project().lights[id]!.position.y).toBe(2650);
    setLightPosition(id, { x: 2000, z: 2000 });
    expect(project().lights[id]!.position.y).toBe(2350);
    setLightPosition(id, { y: 1800 });
    expect(project().lights[id]!.position).toMatchObject({ x: 2000, y: 1800, z: 2000 });
  });

  it('keeps a typed height between the floor and the ceiling over the lamp', () => {
    const id = add('ceiling', 2000, 2000);
    setLightPosition(id, { y: 90000 });
    expect(project().lights[id]!.position.y).toBe(DEFAULT_CEILING_MM);
    setLightPosition(id, { y: -500 });
    expect(project().lights[id]!.position.y).toBe(0);
    // a floor lamp's light stands 1.5 m above its anchor, so its anchor stops that far down
    const floor = add('floor', 1500, 1500);
    setLightPosition(floor, { y: 90000 });
    expect(project().lights[floor]!.position.y).toBe(DEFAULT_CEILING_MM - 1500);
  });

  it('lets a lamp be placed at a given height by the pose, for the 3D drag', () => {
    const env = buildPlaceEnv(project(), store().derived);
    expect(poseFor(env, 'spot', 2000, 2000, 0, true, 1500).position.y).toBe(1500);
    expect(poseFor(env, 'spot', 2000, 2000).position.y).toBe(DEFAULT_CEILING_MM - 30);
  });
});

describe('snap to ceiling', () => {
  it('puts each kind at the ceiling minus its drop, in one labelled row', () => {
    const drops = { ceiling: 50, pendant: 600, spot: 30, strip: 30, floor: 1650, table: 500 };
    for (const [kind, drop] of Object.entries(drops)) {
      const id = add(kind as 'ceiling', 2000, 1800);
      updateLight(id, {}); // a plain edit first, so the snap has history around it
      store().commit('Lower', (d) => {
        d.lights[id]!.position.y = 700;
      });
      const rows = store().history.entries.length;
      expect(snapLightToCeiling(id)).toBe(true);
      expect(project().lights[id]!.position.y).toBe(DEFAULT_CEILING_MM - drop);
      expect(store().history.entries.length).toBe(rows + 1);
      expect(store().history.entries.at(-1)!.label).toBe('Snap lamp to ceiling');
    }
  });

  it('does nothing when the lamp is already there, and refuses a wall lamp', () => {
    const id = add('ceiling');
    const rows = store().history.entries.length;
    expect(snapLightToCeiling(id)).toBe(false);
    expect(store().history.entries.length).toBe(rows);
    const wall = add('wall', 300, 1800);
    expect(snapLightToCeiling(wall)).toBe(false);
    expect(useUiStore.getState().message).toMatch(/wall lamp/i);
    expect(snapLightToCeiling('nope')).toBe(false);
  });

  it('follows the lower section over the lamp', () => {
    addCeilingRect({ x: 1000, y: 1000 }, { x: 3000, y: 3000 }, 2400);
    const id = add('floor', 2000, 2000);
    snapLightToCeiling(id);
    expect(project().lights[id]!.position.y).toBe(2400 - 1650);
  });

  it('undoes in one step', () => {
    const id = add('pendant');
    store().commit('Lower', (d) => {
      d.lights[id]!.position.y = 700;
    });
    snapLightToCeiling(id);
    store().undo();
    expect(project().lights[id]!.position.y).toBe(700);
  });
});

describe('sloped ceiling sections', () => {
  const sloped = (points: [number, number, number][]) => {
    const p = structuredClone(project());
    p.ceilings = {
      s1: {
        id: 's1',
        levelId: Object.keys(p.levels)[0]!,
        polygon: [
          { x: 0, y: 0 },
          { x: 4000, y: 0 },
          { x: 4000, y: 3000 },
          { x: 0, y: 3000 },
        ],
        shape: {
          kind: 'plane',
          points: points.map(([x, y, z]) => ({ x, y, z })) as [
            { x: number; y: number; z: number },
            { x: number; y: number; z: number },
            { x: number; y: number; z: number },
          ],
        },
      },
    };
    return buildPlaceEnv(p, store().derived);
  };

  it('reads the height of the plane at the point', () => {
    // 2000 mm at x = 0 rising to 3000 mm at x = 4000
    const env = sloped([
      [0, 2000, 0],
      [4000, 3000, 0],
      [0, 2000, 3000],
    ]);
    expect(ceilingHeightAt(env, 0, 1000)).toBeCloseTo(2000, 6);
    expect(ceilingHeightAt(env, 2000, 1000)).toBeCloseTo(2500, 6);
    expect(ceilingHeightAt(env, 3800, 1000)).toBeCloseTo(2950, 6);
    expect(ceilingHeightAt(env, 5000, 1000)).toBeNull();
  });

  it('hangs a pendant, a spot and a snapped lamp below the slope, not above it', () => {
    const env = sloped([
      [0, 2000, 0],
      [4000, 3000, 0],
      [0, 2000, 3000],
    ]);
    // at x = 1000 the ceiling is 2250 mm
    expect(poseFor(env, 'pendant', 1000, 1500).position.y).toBe(2250 - 600);
    expect(poseFor(env, 'spot', 1000, 1500).position.y).toBe(2250 - 30);
    expect(poseFor(env, 'ceiling', 3000, 1500).position.y).toBe(2750 - 50);
  });

  it('uses the lowest section where a flat and a sloped section overlap', () => {
    const p = structuredClone(project());
    const poly = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    const level = Object.keys(p.levels)[0]!;
    p.ceilings = {
      flat: { id: 'flat', levelId: level, polygon: poly, shape: { kind: 'flat', height: 2600 } },
      slope: {
        id: 'slope',
        levelId: level,
        polygon: poly,
        shape: {
          kind: 'plane',
          points: [
            { x: 0, y: 2000, z: 0 },
            { x: 4000, y: 3000, z: 0 },
            { x: 0, y: 2000, z: 3000 },
          ],
        },
      },
    };
    const env = buildPlaceEnv(p, store().derived);
    expect(ceilingHeightAt(env, 200, 500)).toBeCloseTo(2050, 6); // slope is lower here
    expect(ceilingHeightAt(env, 3800, 500)).toBeCloseTo(2600, 6); // flat is lower here
  });

  it('skips a vertical plane instead of returning nonsense', () => {
    const env = sloped([
      [0, 0, 0],
      [4000, 0, 0],
      [0, 3000, 0],
    ]);
    expect(ceilingHeightAt(env, 1000, 1000)).toBeNull();
  });
});

describe('strip length and spot tilt', () => {
  it('sets a strip length and keeps the lumens per metre, in one row', () => {
    const id = add('strip');
    const rows = store().history.entries.length;
    expect(setLightLength(id, 2500)).toBe(true);
    expect(project().lights[id]).toMatchObject({ length: 2500, lumens: 2000 });
    expect(store().history.entries.length).toBe(rows + 1);
    expect(setLightLength(id, 2500)).toBe(false);
    setLightLength(id, 99999);
    expect(project().lights[id]!.length).toBe(10000);
    expect(project().lights[id]!.lumens).toBe(8000);
    setLightLength(id, 5);
    expect(project().lights[id]).toMatchObject({ length: 100, lumens: 80 });
    store().undo();
    expect(project().lights[id]!.length).toBe(10000);
  });

  it('keeps the lumens in range when a strip shrinks a lot', () => {
    const id = add('strip');
    setLightLumens(id, 60);
    setLightLength(id, 100);
    expect(project().lights[id]!.lumens).toBe(50);
  });

  it('refuses a length for any other kind', () => {
    expect(setLightLength(add('ceiling'), 2000)).toBe(false);
  });

  it('sets a spot tilt from 0 to 80 and stores no tilt for straight down', () => {
    const id = add('spot');
    expect(setLightTilt(id, 30)).toBe(true);
    expect(project().lights[id]!.tilt).toBe(30);
    setLightTilt(id, 500);
    expect(project().lights[id]!.tilt).toBe(80);
    setLightTilt(id, -4);
    expect('tilt' in project().lights[id]!).toBe(false);
    expect(setLightTilt(add('pendant'), 20)).toBe(false);
    expect(setLightTilt('nope', 20)).toBe(false);
  });

  it('keeps every edited lamp valid for the schema', () => {
    const strip = add('strip');
    const spot = add('spot');
    setLightLength(strip, 3000);
    setLightTilt(spot, 40);
    setLightYaw(spot, 120);
    expect(() => parseProject(JSON.parse(JSON.stringify(project())))).not.toThrow();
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

  it('sets the lumens whole and within 50 to 20000, read in lm', () => {
    const id = add('ceiling');
    setLightLumens(id, 812.4);
    expect(project().lights[id]!.lumens).toBe(812);
    setLightLumens(id, 400000);
    expect(project().lights[id]!.lumens).toBe(20000);
    setLightLumens(id, -1);
    expect(project().lights[id]!.lumens).toBe(50);
    expect(formatHistoryRow(store().history.entries.at(-1)!, { [id]: 'Ceiling lamp' }).text).toBe(
      'Ceiling lamp · Brightness (20000 lm → 50 lm)',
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
    setLightLumens(id, 300);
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

describe('mood presets', () => {
  const clock = () => siteClock(project().site.dateTime, project().site.lng)!;

  it('sets the mood and the site-clock time in one undoable row, keeping the date', () => {
    const date = clock().date;
    const rows = store().history.entries.length;
    expect(setMoodPreset('night')).toBe(true);
    expect(project().environment.mood).toBe('night');
    expect(clock()).toEqual({ date, minutes: 22 * 60 });
    expect(store().history.entries.length).toBe(rows + 1);
    expect(store().history.entries.at(-1)!.label).toBe('Set mood');
    expect(setMoodPreset('evening')).toBe(true);
    expect(clock().minutes).toBe(18 * 60);
    expect(setMoodPreset('day')).toBe(true);
    expect(clock()).toEqual({ date, minutes: 8 * 60 });
    store().undo();
    expect(project().environment.mood).toBe('evening');
    expect(clock().minutes).toBe(18 * 60);
  });

  it('does nothing when the mood and the time are already the preset', () => {
    setMoodPreset('evening');
    const rows = store().history.entries.length;
    expect(setMoodPreset('evening')).toBe(false);
    expect(store().history.entries.length).toBe(rows);
  });

  it('still moves the time when only the time differs, and uses the site longitude', () => {
    setMoodPreset('evening');
    store().commit('t', (d) => {
      d.site.dateTime = fromSiteClock(clock().date, 600, d.site.lng)!;
    });
    expect(setMoodPreset('evening')).toBe(true);
    expect(clock().minutes).toBe(18 * 60);
    store().commit('t', (d) => {
      d.site.lng = 0;
    });
    setMoodPreset('night');
    expect(project().site.dateTime.slice(11, 16)).toBe('22:00');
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

  it('starts with the environment light off, and the field absent', () => {
    expect('envLight' in project().environment).toBe(false);
  });

  it('turns the environment light on and off as one undoable row each', () => {
    const rows = store().history.entries.length;
    expect(setEnvLight(true)).toBe(true);
    expect(project().environment.envLight).toBe(true);
    const entry = store().history.entries.at(-1)!;
    expect(entry.label).toBe('Set environment light');
    expect(entry).toMatchObject({ targetKind: 'project', targetId: null, field: 'envLight' });
    expect(setEnvLight(false)).toBe(true);
    expect(project().environment.envLight).toBe(false);
    expect(store().history.entries.length).toBe(rows + 2);
    store().undo();
    expect(project().environment.envLight).toBe(true);
    store().undo();
    expect('envLight' in project().environment).toBe(false);
    store().redo();
    expect(project().environment.envLight).toBe(true);
  });

  it('does nothing when the environment light already has that value', () => {
    const rows = store().history.entries.length;
    // absent counts as off
    expect(setEnvLight(false)).toBe(false);
    expect('envLight' in project().environment).toBe(false);
    setEnvLight(true);
    expect(setEnvLight(true)).toBe(false);
    expect(store().history.entries.length).toBe(rows + 1);
  });

  it('leaves the mood alone when the environment light changes', () => {
    setMood('evening');
    setEnvLight(true);
    expect(project().environment).toEqual({ mood: 'evening', envLight: true });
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
