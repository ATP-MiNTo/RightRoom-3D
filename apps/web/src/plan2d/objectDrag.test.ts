import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { obbBounds } from '@rp/geometry';
import { planClearance } from '../objects/clearance';
import { addPreset, updateObject } from '../objects/actions';
import { addOpening, drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { infoOf, itemOf, swingZones } from './objectDrag';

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
});
