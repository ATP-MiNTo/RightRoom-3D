import { beforeEach, describe, expect, it } from 'vitest';
import { ALL_HELPERS_OFF, DEFAULT_HELPERS } from '@rp/geometry';
import { createEmptyProject, type Id } from '@rp/schema';
import { addLight, setLightYaw } from '../lights/actions';
import { addPreset } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { beginLampDrag, beginStripEndDrag } from './lampDrag';

const store = () => useProjectStore.getState();
const lights = () => store().project.lights;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useDragStore.getState().clear();
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
});

const begin = (ids: Id[], grabbed: Id, start = { x: 0, y: 0 }, helpers = DEFAULT_HELPERS) => {
  const s = store();
  return beginLampDrag(s.project, s.derived, helpers, ids, grabbed, start)!;
};

describe('dragging a lamp', () => {
  it('previews in the drag store and commits once on release', () => {
    const id = addLight('ceiling', 1000, 1000)!;
    const rows = store().history.entries.length;
    const drag = begin([id], id);
    drag.move({ x: 500, y: 250 }, false);
    expect(useDragStore.getState().lightPoses[id]!.position).toMatchObject({ x: 1500, z: 1250 });
    // nothing is committed while moving
    expect(lights()[id]!.position.x).toBe(1000);
    expect(store().history.entries.length).toBe(rows);
    drag.move({ x: 600, y: 250 }, false);
    expect(drag.moved()).toBe(true);
    expect(drag.end()).toBe(true);
    expect(lights()[id]!.position).toMatchObject({ x: 1600, z: 1250 });
    expect(store().history.entries.length).toBe(rows + 1);
    expect(useDragStore.getState().lightPoses).toEqual({});
    store().undo();
    expect(lights()[id]!.position).toMatchObject({ x: 1000, z: 1000 });
  });

  it('snaps to the grid step and skips snapping with Alt', () => {
    const id = addLight('ceiling', 1000, 1000)!;
    const helpers = { ...ALL_HELPERS_OFF, gridSnap: true, gridStep: 100 as const };
    const drag = begin([id], id, { x: 0, y: 0 }, helpers);
    drag.move({ x: 437, y: 212 }, false);
    expect(useDragStore.getState().lightPoses[id]!.position).toMatchObject({ x: 1400, z: 1200 });
    drag.move({ x: 437, y: 212 }, true);
    expect(useDragStore.getState().lightPoses[id]!.position).toMatchObject({ x: 1437, z: 1212 });
    drag.cancel();
  });

  it('commits nothing when released where it started, and on cancel', () => {
    const id = addLight('ceiling', 1000, 1000)!;
    const rows = store().history.entries.length;
    const still = begin([id], id);
    still.move({ x: 0, y: 0 }, false);
    expect(still.end()).toBe(false);
    const quit = begin([id], id);
    quit.move({ x: 300, y: 0 }, false);
    quit.cancel();
    expect(useDragStore.getState().lightPoses).toEqual({});
    expect(store().history.entries.length).toBe(rows);
  });

  it('moves every selected lamp by the same offset, each placed for its own kind', () => {
    const a = addLight('ceiling', 1000, 1000)!;
    const b = addLight('floor', 2000, 1000)!;
    const drag = begin([a, b], a);
    drag.move({ x: 300, y: 200 }, false);
    drag.end();
    expect(lights()[a]!.position).toMatchObject({ x: 1300, z: 1200 });
    expect(lights()[b]!.position).toMatchObject({ x: 2300, z: 1200, y: 0 });
  });

  it('lifts a floor lamp onto an object and drops it again beside it', () => {
    const cab = addPreset('cabinet', 3000, 2000)!;
    const top = store().project.objects[cab]!.position.y + 720;
    const id = addLight('floor', 1000, 2000)!;
    const drag = begin([id], id);
    drag.move({ x: 2000, y: 0 }, false);
    expect(useDragStore.getState().lightPoses[id]!.position.y).toBe(top);
    drag.move({ x: 1500, y: 0 }, false);
    expect(useDragStore.getState().lightPoses[id]!.position.y).toBe(0);
    drag.cancel();
  });

  it('keeps a ceiling lamp at the ceiling height wherever it goes', () => {
    const id = addLight('pendant', 1000, 1000)!;
    const y = lights()[id]!.position.y;
    const drag = begin([id], id);
    drag.move({ x: 1200, y: 800 }, false);
    expect(useDragStore.getState().lightPoses[id]!.position.y).toBe(y);
    drag.cancel();
  });

  it('keeps a wall lamp flush against a wall and turns it to face the room', () => {
    const id = addLight('wall', 300, 1800)!;
    expect(lights()[id]!.yaw).toBe(90);
    const drag = begin([id], id, { x: 300, y: 1800 });
    // pointer to the top wall region
    drag.move({ x: 1500, y: 300 }, false);
    const pose = useDragStore.getState().lightPoses[id]!;
    expect(pose.position.z).toBe(110);
    expect(pose.yaw).toBe(0);
    drag.end();
    expect(lights()[id]!.yaw).toBe(0);
  });

  it('leaves the wall alone with Alt held', () => {
    const id = addLight('wall', 300, 1800)!;
    const drag = begin([id], id, { x: 0, y: 0 });
    drag.move({ x: 100, y: 0 }, true);
    expect(useDragStore.getState().lightPoses[id]!.position.x).toBe(210);
    drag.cancel();
  });

  it('shows alignment guides against a neighbouring object', () => {
    addPreset('cabinet', 2000, 2500);
    const id = addLight('ceiling', 1000, 2000)!;
    const drag = begin([id], id);
    drag.move({ x: 1000, y: 0 }, false);
    // x = 2000 is the cabinet's centre line
    expect(useDragStore.getState().lightPoses[id]!.position.x).toBe(2000);
    expect(useDragStore.getState().guides.length).toBeGreaterThan(0);
    drag.cancel();
  });

  it('refuses a grab on a lamp that is not selected or does not exist', () => {
    const id = addLight('ceiling', 1000, 1000)!;
    const s = store();
    expect(beginLampDrag(s.project, s.derived, DEFAULT_HELPERS, [], id, { x: 0, y: 0 })).toBeNull();
    expect(
      beginLampDrag(s.project, s.derived, DEFAULT_HELPERS, ['nope'], 'nope', { x: 0, y: 0 }),
    ).toBeNull();
  });
});

describe('dragging a lamp for height', () => {
  it('sets the grabbed lamp height outright and keeps its plan point', () => {
    const id = addLight('floor', 1500, 1500)!;
    const drag = begin([id], id, { x: 1500, y: 1500 });
    drag.move({ x: 1500, y: 1500 }, false, 600);
    expect(useDragStore.getState().lightPoses[id]!.position).toMatchObject({
      x: 1500,
      y: 600,
      z: 1500,
    });
    expect(drag.moved()).toBe(true);
    expect(drag.end()).toBe(true);
    expect(lights()[id]!.position).toMatchObject({ x: 1500, y: 600, z: 1500 });
    // a height past the ceiling is held under it
    const again = begin([id], id, { x: 1500, y: 1500 });
    again.move({ x: 1500, y: 1500 }, false, 99999);
    expect(useDragStore.getState().lightPoses[id]!.position.y).toBe(2700 - 1500);
    again.cancel();
  });

  it('keeps the yaw of any kind while dragging', () => {
    const id = addLight('spot', 1500, 1500)!;
    setLightYaw(id, 120);
    const drag = begin([id], id);
    drag.move({ x: 200, y: 0 }, false);
    expect(useDragStore.getState().lightPoses[id]!.yaw).toBe(120);
    drag.cancel();
  });
});

describe('stretching a strip by an end', () => {
  const begun = (id: Id, sign: 1 | -1) => {
    const s = store();
    return beginStripEndDrag(s.project, s.derived, id, sign)!;
  };

  it('keeps the far end, previews length and position, and commits once', () => {
    const id = addLight('strip', 2000, 1500)!;
    const rows = store().history.entries.length;
    const drag = begun(id, 1);
    // the right end is at x = 2500; drag it to 3100
    drag.move({ x: 3100, y: 1500 }, false);
    const live = useDragStore.getState();
    expect(live.lightLive[id]).toEqual({ length: 1600 });
    expect(live.lightPoses[id]!.position).toMatchObject({ x: 2300, z: 1500 });
    expect(lights()[id]!.length).toBeUndefined();
    expect(drag.end()).toBe(true);
    expect(lights()[id]).toMatchObject({ length: 1600, lumens: 1280 });
    expect(lights()[id]!.position.x).toBe(2300);
    expect(store().history.entries.length).toBe(rows + 1);
    expect(useDragStore.getState().lightLive[id]).toBeUndefined();
    store().undo();
    expect(lights()[id]!.length).toBeUndefined();
    expect(lights()[id]!.position.x).toBe(2000);
  });

  it('drags the left end the other way, keeps 100 to 10000 mm and rounds to 10 mm', () => {
    const id = addLight('strip', 2000, 1500)!;
    const drag = begun(id, -1);
    drag.move({ x: 1234, y: 1500 }, false);
    expect(useDragStore.getState().lightLive[id]!.length).toBe(1270);
    drag.move({ x: 1234, y: 1500 }, true);
    expect(useDragStore.getState().lightLive[id]!.length).toBe(1266);
    drag.move({ x: 2400, y: 1500 }, false);
    expect(useDragStore.getState().lightLive[id]!.length).toBe(100);
    drag.move({ x: -90000, y: 1500 }, false);
    expect(useDragStore.getState().lightLive[id]!.length).toBe(10000);
    drag.cancel();
    expect(useDragStore.getState().lightLive[id]).toBeUndefined();
    expect(lights()[id]!.length).toBeUndefined();
  });

  it('follows the strip yaw', () => {
    const id = addLight('strip', 2000, 1500)!;
    setLightYaw(id, 90);
    // yaw 90 turns the strip's +x end towards -y on the plan (the symbol rotates by -yaw)
    const drag = begun(id, 1);
    drag.move({ x: 2000, y: 700 }, false);
    expect(useDragStore.getState().lightLive[id]!.length).toBe(1300);
    drag.cancel();
  });

  it('commits nothing when the length did not change, and refuses other kinds', () => {
    const id = addLight('strip', 2000, 1500)!;
    const drag = begun(id, 1);
    drag.move({ x: 2500, y: 1500 }, false);
    expect(drag.end()).toBe(false);
    const floor = addLight('floor', 1000, 1000)!;
    const s = store();
    expect(beginStripEndDrag(s.project, s.derived, floor, 1)).toBeNull();
    expect(beginStripEndDrag(s.project, s.derived, 'nope', 1)).toBeNull();
  });
});
