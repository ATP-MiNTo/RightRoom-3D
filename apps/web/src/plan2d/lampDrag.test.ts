import { beforeEach, describe, expect, it } from 'vitest';
import { ALL_HELPERS_OFF, DEFAULT_HELPERS } from '@rp/geometry';
import { createEmptyProject, type Id } from '@rp/schema';
import { addLight } from '../lights/actions';
import { addPreset } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { beginLampDrag } from './lampDrag';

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
