import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { planClearance } from '../objects/clearance';
import { addPreset, updateObject } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { infoOf, itemOf } from './objectDrag';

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
