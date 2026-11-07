import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { ALL_HELPERS_OFF, DEFAULT_HELPERS, obbBounds } from '@rp/geometry';
import { planClearance } from '../objects/clearance';
import { addPreset, setLean, updateObject } from '../objects/actions';
import { addOpening, drawWall, updateOpening } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { beginDrag, infoOf, itemOf, swingZones } from './objectDrag';
import { useDragStore } from '../store/dragStore';

const store = () => useProjectStore.getState();

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
});

describe('clearance of a mirrored object', () => {
  const zoneCentreX = (mirrorX: boolean): number => {
    const id = addPreset('cabinet', 2000, 1800)!;
    updateObject(id, {
      clearance: { front: 0, back: 0, left: 200, right: 0 },
      ...(mirrorX ? { mirrorX: true } : {}),
    });
    const info = infoOf(store().project, id)!;
    return itemOf(info, info.start, true).clearance!.cx;
  };

  it('lies on the left of the body when not mirrored', () => {
    expect(zoneCentreX(false)).toBe(1900);
  });

  it('moves to the other side when mirrored, with the same extent', () => {
    expect(zoneCentreX(true)).toBe(2100);
  });

  it('swaps left and right and leaves front and back alone', () => {
    const c = { front: 10, back: 20, left: 200, right: 30 };
    expect(planClearance(c, true)).toEqual({ front: 10, back: 20, left: 30, right: 200 });
    expect(planClearance(c, false)).toBe(c);
    expect(planClearance(c, undefined)).toBe(c);
  });
});

describe('footprint of a leaning object', () => {
  const infoFor = (tilt: number, pivot: number) => {
    const id = addPreset('cabinet', 2000, 1800)!;
    if (tilt) setLean(id, 'x', tilt);
    if (pivot) setLean(id, 'z', pivot);
    return infoOf(store().project, id)!;
  };

  it('is exactly the parts box when upright', () => {
    const i = infoFor(0, 0);
    expect([i.w, i.d, i.lo, i.hi]).toEqual([800, 600, 0, 720]);
    const item = itemOf(i, i.start, false);
    expect([item.obb.hx, item.obb.hy, item.y0, item.y1]).toEqual([400, 300, 0, 720]);
  });

  it('is larger when tilted, and the stacking height follows the highest point', () => {
    const flat = itemOf(infoFor(0, 0), { x: 2000, y: 0, z: 1800 }, false);
    const i = infoFor(30, 0);
    const tilted = itemOf(i, { x: 2000, y: 100, z: 1800 }, false);
    expect(tilted.obb.hy).toBeGreaterThan(flat.obb.hy);
    expect(tilted.obb.hx).toBe(flat.obb.hx);
    expect(tilted.y0).toBeLessThan(100);
    expect(tilted.y1).toBeCloseTo(100 + i.hi, 6);
    expect(i.hi).toBeLessThan(720 + 600);
  });

  it('grows along x with a pivot', () => {
    const flat = itemOf(infoFor(0, 0), { x: 2000, y: 0, z: 1800 }, false);
    const pivoted = itemOf(infoFor(0, 25), { x: 2000, y: 0, z: 1800 }, false);
    expect(pivoted.obb.hx).toBeGreaterThan(flat.obb.hx);
  });
});

describe('dragging for height', () => {
  const begin = (ids: string[], grabbed: string, helpers = DEFAULT_HELPERS) => {
    const o = store().project.objects[grabbed]!;
    const start = { x: o.position.x, y: o.position.z };
    return { start, c: beginDrag(store().project, store().derived, helpers, ids, grabbed, start)! };
  };
  const posOf = (id: string) => store().project.objects[id]!.position;

  it('raises the object to the given elevation, keeping x and z, in one commit', () => {
    const id = addPreset('cabinet', 2000, 1800)!;
    const { start, c } = begin([id], id);
    const before = store().history.cursor;
    c.move(start, false, 1000);
    expect(useDragStore.getState().objectPositions[id]).toMatchObject({
      x: 2000,
      y: 1000,
      z: 1800,
    });
    expect(c.end()).toBe(true);
    expect(posOf(id)).toEqual({ x: 2000, y: 1000, z: 1800 });
    expect(store().history.cursor).toBe(before + 1);
  });

  it('snaps to the floor when released within 20 mm of it, so nothing changes', () => {
    const id = addPreset('cabinet', 2000, 1800)!;
    const { start, c } = begin([id], id);
    c.move(start, false, 15);
    expect(c.end()).toBe(false);
    expect(posOf(id).y).toBe(0);
  });

  it('never lowers an upright object below the floor', () => {
    const id = addPreset('cabinet', 2000, 1800)!;
    const { start, c } = begin([id], id);
    c.move(start, true, -400);
    expect(useDragStore.getState().objectPositions[id]!.y).toBe(0);
    c.cancel();
  });

  it('stacks on the top of an object below it within 20 mm', () => {
    const lower = addPreset('cabinet', 2000, 1800)!;
    const upper = addPreset('box', 2000, 1800)!;
    const { start, c } = begin([upper], upper);
    c.move(start, false, 735);
    expect(c.end()).toBe(true);
    expect(posOf(upper).y).toBe(720);
    expect(posOf(lower).y).toBe(0);
  });

  it('lets a leaning object go below its origin height, but keeps its lowest point as the rest point', () => {
    const id = addPreset('cabinet', 2000, 1800)!;
    setLean(id, 'x', 30);
    const lo = infoOf(store().project, id)!.lo;
    expect(lo).toBeLessThan(-100);
    const { start, c } = begin([id], id);
    c.move(start, false, -lo - 10);
    // the lowest point is 10 mm up, within the floor snap, so the origin sits where it rests
    expect(c.end()).toBe(true);
    expect(posOf(id).y).toBeCloseTo(-lo, 0);
  });

  it('moves the other members of a selection by the same height', () => {
    const a = addPreset('box', 1000, 800)!;
    const b = addPreset('box', 3000, 800)!;
    store().commit('Raise b', (d) => void (d.objects[b]!.position.y = 200));
    const { start, c } = begin([a, b], a, ALL_HELPERS_OFF);
    c.move(start, false, 300);
    expect(c.end()).toBe(true);
    expect(posOf(a).y).toBe(300);
    expect(posOf(b).y).toBe(500);
  });

  it('stops a selection at the floor when its lowest member reaches it', () => {
    const a = addPreset('box', 1000, 800)!;
    const b = addPreset('box', 3000, 800)!;
    store().commit('Raise', (d) => {
      d.objects[a]!.position.y = 400;
      d.objects[b]!.position.y = 100;
    });
    const { start, c } = begin([a, b], a, ALL_HELPERS_OFF);
    // b is 100 up, so 100 is the most the pair can drop
    c.move(start, false, -500);
    expect(c.end()).toBe(true);
    expect(posOf(a).y).toBe(300);
    expect(posOf(b).y).toBe(0);
  });
});

describe('swingZones', () => {
  it('puts a door without a swing on the -n side, as the panel shows "in"', () => {
    const wallId = Object.values(store().project.walls).find((w) => {
      const a = store().project.nodes[w.startNodeId]!.pos;
      const b = store().project.nodes[w.endNodeId]!.pos;
      return a.y === 0 && b.y === 0;
    })!.id;
    const id = addOpening(wallId, 2000, 'swingDoor', 'right')!;
    store().commit('Clear swing', (d) => void delete d.openings[id]!.swing);
    const zones = swingZones(store().project);
    expect(zones).toHaveLength(1);
    expect(obbBounds(zones[0]!).maxY).toBeLessThanOrEqual(0);
  });

  const topWall = () =>
    Object.values(store().project.walls).find((w) => {
      const a = store().project.nodes[w.startNodeId]!.pos;
      const b = store().project.nodes[w.endNodeId]!.pos;
      return a.y === 0 && b.y === 0;
    })!.id;

  it('gives a casement window a zone and a fixed or sliding window none', () => {
    const wall = topWall();
    addOpening(wall, 1000, 'casementWindow', 'left');
    addOpening(wall, 2500, 'fixedWindow', 'left');
    addOpening(wall, 3000, 'slidingWindow', 'left');
    addOpening(wall, 3500, 'slidingDoor', 'left');
    expect(swingZones(store().project)).toHaveLength(1);
  });

  it('gives a double door one zone per leaf, each as wide as its leaf', () => {
    const wall = topWall();
    const id = addOpening(wall, 2000, 'doubleDoor', 'left')!;
    updateOpening(id, { leafSplit: 75, activeLeaf: 'left' });
    const o = store().project.openings[id]!;
    const zones = swingZones(store().project);
    expect(zones).toHaveLength(2);
    expect(zones.map((z) => z.hx * 2)).toEqual([1200, 400]);
    const bounds = zones.map(obbBounds);
    expect(bounds[0]!.minX).toBe(o.offset);
    expect(bounds[0]!.maxX).toBe(o.offset + 1200);
    expect(bounds[1]!.minX).toBe(o.offset + 1200);
    expect(bounds[1]!.maxX).toBe(o.offset + o.width);
  });
});
