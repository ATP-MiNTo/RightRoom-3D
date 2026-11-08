import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { addOpening, drawWall } from '../../store/actions';
import { useDragStore } from '../../store/dragStore';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { selectTool } from './select';
import type { PlanPointer } from './types';

const store = () => useProjectStore.getState();

const ptr = (x: number, y: number, target: PlanPointer['target']): PlanPointer => ({
  mm: { x, y },
  px: { x, y: y * 0 },
  target,
  ctrl: false,
  shift: false,
  alt: false,
  button: 0,
});

let wallId: string;
let openingId: string;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ planGrid: 0 });
  drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
  wallId = Object.keys(store().project.walls)[0]!;
  openingId = addOpening(wallId, 1000, 'swingDoor', 'left')!;
});

const target = () => ({ kind: 'opening', id: openingId });

describe('dragging an opening along its wall', () => {
  it('previews in the drag store and commits once on release; undo restores it', () => {
    const before = store().project.openings[openingId]!.offset;
    const seq = store().history.cursor;
    selectTool.down(ptr(1000, 0, target()));
    selectTool.move(ptr(1500, 0, target()));
    expect(useDragStore.getState().openingOffsets[openingId]).toBe(before + 500);
    selectTool.move(ptr(2000, 0, target()));
    expect(store().history.cursor).toBe(seq);
    expect(store().project.openings[openingId]!.offset).toBe(before);
    selectTool.up(ptr(2000, 0, target()));
    expect(store().history.cursor).toBe(seq + 1);
    expect(store().project.openings[openingId]!.offset).toBe(before + 1000);
    expect(useDragStore.getState().openingOffsets).toEqual({});
    store().undo();
    expect(store().project.openings[openingId]!.offset).toBe(before);
  });

  it('stops at the wall ends', () => {
    const w = store().project.openings[openingId]!.width;
    selectTool.down(ptr(1000, 0, target()));
    selectTool.move(ptr(9000, 0, target()));
    selectTool.up(ptr(9000, 0, target()));
    expect(store().project.openings[openingId]!.offset).toBe(4000 - w);
  });

  it('does not commit when the offset did not change or the drag is cancelled', () => {
    const seq = store().history.cursor;
    selectTool.down(ptr(1000, 0, target()));
    selectTool.up(ptr(1000, 0, target()));
    selectTool.down(ptr(1000, 0, target()));
    selectTool.move(ptr(1800, 0, target()));
    expect(selectTool.cancel()).toBe(true);
    expect(useDragStore.getState().openingOffsets).toEqual({});
    expect(store().history.cursor).toBe(seq);
  });

  it('snaps to the plan grid when it is on', () => {
    useUiStore.setState({ planGrid: 100 });
    const before = store().project.openings[openingId]!.offset;
    selectTool.down(ptr(1000, 0, target()));
    selectTool.move(ptr(1049 + 0, 0, target()));
    selectTool.up(ptr(1049, 0, target()));
    expect(store().project.openings[openingId]!.offset % 100).toBe(0);
    expect(Math.abs(store().project.openings[openingId]!.offset - before)).toBeLessThanOrEqual(50);
  });
});
