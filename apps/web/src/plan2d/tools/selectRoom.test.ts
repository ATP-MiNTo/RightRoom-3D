import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../../store/actions';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { usePlanView } from '../viewStore';
import { selectTool } from './select';
import type { PlanPointer } from './types';

const store = () => useProjectStore.getState();

const ptr = (px: number, py: number, target: PlanPointer['target'], ctrl = false): PlanPointer => ({
  mm: { x: px, y: py },
  px: { x: px, y: py },
  target,
  ctrl,
  shift: false,
  alt: false,
  button: 0,
});

let roomId: string;
const room = () => ({ kind: 'room' as const, id: roomId });

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ planGrid: 0, tool: 'select' });
  useUiStore.getState().clearSelection();
  drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
  drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
  drawWall({ x: 4000, y: 3000 }, { x: 0, y: 3000 }, 100);
  drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
  roomId = Object.keys(store().project.rooms)[0]!;
  usePlanView.setState({ originX: 0, originY: 0 });
});

const sel = () => useUiStore.getState().selection;

describe('select tool on a room', () => {
  it('selects the room when the pointer is released without a drag', () => {
    selectTool.down(ptr(100, 100, room()));
    expect(sel().kind).toBe('none');
    selectTool.move(ptr(102, 101, room()));
    selectTool.up(ptr(102, 101, room()));
    expect(sel()).toEqual({ kind: 'room', ids: [roomId], partId: null });
  });

  it('pans from the press point and does not select when dragged past the threshold', () => {
    useUiStore.getState().select('wall', [Object.keys(store().project.walls)[0]!]);
    const before = { x: usePlanView.getState().originX, y: usePlanView.getState().originY };
    selectTool.down(ptr(100, 100, room()));
    selectTool.move(ptr(110, 100, room()));
    expect(sel().kind).toBe('none');
    expect(usePlanView.getState().originX).not.toBe(before.x);
    const afterFirst = usePlanView.getState().originX;
    selectTool.move(ptr(120, 100, room()));
    expect(usePlanView.getState().originX).not.toBe(afterFirst);
    selectTool.up(ptr(120, 100, room()));
    expect(sel().kind).toBe('none');
  });

  it('pans by the whole distance from the press point', () => {
    selectTool.down(ptr(100, 100, room()));
    const start = usePlanView.getState().originX;
    selectTool.move(ptr(110, 100, room()));
    const first = start - usePlanView.getState().originX;
    selectTool.up(ptr(110, 100, room()));
    selectTool.down(ptr(100, 100, { kind: 'room', id: roomId }));
    const s2 = usePlanView.getState().originX;
    selectTool.move(ptr(103, 100, room()));
    expect(usePlanView.getState().originX).toBe(s2);
    selectTool.up(ptr(103, 100, room()));
    expect(first).not.toBe(0);
  });

  it('does nothing on Ctrl-click', () => {
    selectTool.down(ptr(100, 100, room(), true));
    selectTool.move(ptr(200, 100, room(), true));
    selectTool.up(ptr(200, 100, room(), true));
    expect(sel().kind).toBe('none');
    expect(usePlanView.getState().originX).toBe(0);
  });

  it('still pans immediately on empty space and clears the selection', () => {
    useUiStore.getState().select('room', [roomId]);
    selectTool.down(ptr(100, 100, null));
    expect(sel().kind).toBe('none');
    selectTool.move(ptr(101, 100, null));
    expect(usePlanView.getState().originX).not.toBe(0);
    selectTool.up(ptr(101, 100, null));
  });

  it('drops a pending room click on cancel', () => {
    selectTool.down(ptr(100, 100, room()));
    expect(selectTool.cancel()).toBe(true);
    selectTool.up(ptr(100, 100, room()));
    expect(sel().kind).toBe('none');
  });
});
