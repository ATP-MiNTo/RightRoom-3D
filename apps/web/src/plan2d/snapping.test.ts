import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import {
  axisDirection,
  axisLock,
  nearestNode,
  nearestOnWall,
  snapPlanPoint,
  snapToGrid,
} from './snapping';
import { mmToScreen, screenToMm } from './viewStore';

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('T'));
  drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
});
const project = () => useProjectStore.getState().project;

describe('plan snapping', () => {
  it('rounds to the grid, or to whole mm when the grid is off', () => {
    expect(snapToGrid({ x: 123, y: 7 }, 50)).toEqual({ x: 100, y: 0 });
    expect(snapToGrid({ x: 123.4, y: 7.6 }, 0)).toEqual({ x: 123, y: 8 });
  });

  it('snaps to a node within 100 mm before anything else', () => {
    expect(nearestNode(project(), { x: 60, y: 60 })).toEqual({ x: 0, y: 0 });
    expect(nearestNode(project(), { x: 300, y: 300 })).toBeNull();
    expect(snapPlanPoint(project(), { x: 4050, y: 30 }, 10)).toEqual({
      point: { x: 4000, y: 0 },
      kind: 'node',
    });
  });

  it('snaps onto a wall centre line with the position along it on the grid', () => {
    expect(nearestOnWall(project(), { x: 2013, y: 80 })).toMatchObject({
      point: { x: 2013, y: 0 },
      u: 2013,
    });
    expect(snapPlanPoint(project(), { x: 2013, y: 80 }, 50)).toEqual({
      point: { x: 2000, y: 0 },
      kind: 'wall',
    });
    expect(nearestOnWall(project(), { x: 2000, y: 500 })).toBeNull();
    expect(nearestOnWall(project(), { x: 5000, y: 10 })).toBeNull();
  });

  it('falls back to the grid', () => {
    expect(snapPlanPoint(project(), { x: 2013, y: 1234 }, 10)).toEqual({
      point: { x: 2010, y: 1230 },
      kind: 'grid',
    });
    expect(snapPlanPoint(project(), { x: 2013, y: 1234 }, 0).kind).toBe('none');
  });

  it('locks to the dominant axis', () => {
    expect(axisLock({ x: 0, y: 0 }, { x: 500, y: 100 })).toEqual({ x: 500, y: 0 });
    expect(axisLock({ x: 0, y: 0 }, { x: 100, y: -500 })).toEqual({ x: 0, y: -500 });
    expect(axisDirection({ x: 0, y: 0 }, { x: -10, y: 5 })).toEqual({ x: -1, y: 0 });
    expect(axisDirection({ x: 0, y: 0 }, { x: 0, y: 0 })).toEqual({ x: 1, y: 0 });
  });

  it('converts between screen pixels and plan mm', () => {
    const v = { scale: 0.5, originX: -100, originY: 200 };
    expect(screenToMm(v, 100, 50)).toEqual({ x: 100, y: 300 });
    expect(mmToScreen(v, { x: 100, y: 300 })).toEqual({ x: 100, y: 50 });
  });
});
