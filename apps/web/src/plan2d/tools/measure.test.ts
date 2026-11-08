import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../../store/actions';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { snapMeasure } from './measure';

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
});

// the inner corner of the room is at (50, 50)
describe('snapMeasure', () => {
  it('with the grid Off places the point freely, even next to a corner', () => {
    useUiStore.setState({ planGrid: 0 });
    expect(snapMeasure({ x: 53.4, y: 61.6 })).toEqual({ x: 53, y: 62 });
    expect(snapMeasure({ x: 1234.2, y: 777.7 })).toEqual({ x: 1234, y: 778 });
  });

  it('with a grid on snaps to an inner corner first, then to the grid', () => {
    useUiStore.setState({ planGrid: 10 });
    expect(snapMeasure({ x: 53, y: 61 })).toEqual({ x: 50, y: 50 });
    expect(snapMeasure({ x: 1234, y: 777 })).toEqual({ x: 1230, y: 780 });
  });
});
