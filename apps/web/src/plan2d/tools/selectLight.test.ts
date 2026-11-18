import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, type Id } from '@rp/schema';
import { addLight } from '../../lights/actions';
import { drawWall } from '../../store/actions';
import { useDragStore } from '../../store/dragStore';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { selectTool } from './select';
import type { PlanPointer } from './types';

const store = () => useProjectStore.getState();

const ptr = (
  x: number,
  y: number,
  target: PlanPointer['target'],
  over: Partial<PlanPointer> = {},
): PlanPointer => ({
  mm: { x, y },
  px: { x: x / 10, y: y / 10 },
  target,
  ctrl: false,
  shift: false,
  alt: false,
  button: 0,
  ...over,
});

let a: Id;
let b: Id;
const hit = (id: Id) => ({ kind: 'light', id });

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ planGrid: 0 });
  useUiStore.getState().clearSelection();
  useDragStore.getState().clear();
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  a = addLight('ceiling', 1000, 1000)!;
  b = addLight('floor', 2000, 2000)!;
});

describe('the select tool and lamps', () => {
  it('selects a lamp on a click without writing history', () => {
    const rows = store().history.entries.length;
    selectTool.down(ptr(1000, 1000, hit(a)));
    selectTool.up(ptr(1000, 1000, hit(a)));
    expect(useUiStore.getState().selection).toMatchObject({ kind: 'light', ids: [a] });
    expect(store().history.entries.length).toBe(rows);
  });

  it('adds to and removes from the selection with Ctrl', () => {
    selectTool.down(ptr(1000, 1000, hit(a)));
    selectTool.up(ptr(1000, 1000, hit(a)));
    selectTool.down(ptr(2000, 2000, hit(b), { ctrl: true }));
    selectTool.up(ptr(2000, 2000, hit(b), { ctrl: true }));
    expect(useUiStore.getState().selection.ids).toEqual([a, b]);
    selectTool.down(ptr(2000, 2000, hit(b), { ctrl: true }));
    selectTool.up(ptr(2000, 2000, hit(b), { ctrl: true }));
    expect(useUiStore.getState().selection.ids).toEqual([a]);
  });

  it('drags a lamp past the threshold and commits once on release', () => {
    const rows = store().history.entries.length;
    selectTool.down(ptr(1000, 1000, hit(a)));
    selectTool.move(ptr(1003, 1000, hit(a)));
    // under 4 px: still a click
    expect(useDragStore.getState().lightPoses).toEqual({});
    selectTool.move(ptr(1500, 1200, hit(a)));
    selectTool.move(ptr(1800, 1300, hit(a)));
    expect(useDragStore.getState().lightPoses[a]!.position).toMatchObject({ x: 1800, z: 1300 });
    expect(store().history.entries.length).toBe(rows);
    selectTool.up(ptr(1800, 1300, hit(a)));
    expect(store().project.lights[a]!.position).toMatchObject({ x: 1800, z: 1300 });
    expect(store().history.entries.length).toBe(rows + 1);
    expect(useDragStore.getState().lightPoses).toEqual({});
  });

  it('drags every selected lamp together', () => {
    useUiStore.getState().select('light', [a, b]);
    selectTool.down(ptr(1000, 1000, hit(a)));
    selectTool.move(ptr(1500, 1500, hit(a)));
    selectTool.up(ptr(1500, 1500, hit(a)));
    expect(store().project.lights[a]!.position).toMatchObject({ x: 1500, z: 1500 });
    expect(store().project.lights[b]!.position).toMatchObject({ x: 2500, z: 2500 });
  });

  it('abandons a drag on cancel and keeps the lamp where it was', () => {
    selectTool.down(ptr(1000, 1000, hit(a)));
    selectTool.move(ptr(1600, 1000, hit(a)));
    expect(selectTool.cancel()).toBe(true);
    selectTool.up(ptr(1600, 1000, hit(a)));
    expect(store().project.lights[a]!.position.x).toBe(1000);
    expect(useDragStore.getState().lightPoses).toEqual({});
  });

  it('does not start a drag with Ctrl held on a lamp that gets deselected', () => {
    useUiStore.getState().select('light', [a]);
    selectTool.down(ptr(1000, 1000, hit(a), { ctrl: true }));
    selectTool.move(ptr(2000, 1000, hit(a)));
    selectTool.up(ptr(2000, 1000, hit(a)));
    expect(store().project.lights[a]!.position.x).toBe(1000);
    expect(useUiStore.getState().selection.kind).toBe('none');
  });
});
