import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, type Id } from '@rp/schema';
import { addLight } from '../lights/actions';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { handleKey } from './shortcuts';

const store = () => useProjectStore.getState();
const press = (key: string, init: KeyboardEventInit = {}) =>
  handleKey(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));

let a: Id;
let b: Id;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  a = addLight('ceiling', 1000, 1000)!;
  b = addLight('strip', 2000, 2000)!;
  useUiStore.setState({ rotationStep: 15, message: '' });
});

describe('keys with a lamp selected', () => {
  it('Delete removes the selected lamps in one step and clears the selection', () => {
    useUiStore.getState().select('light', [a, b]);
    const rows = store().history.entries.length;
    press('Delete');
    expect(Object.keys(store().project.lights)).toHaveLength(0);
    expect(store().history.entries.length).toBe(rows + 1);
    expect(useUiStore.getState().selection.kind).toBe('none');
    store().undo();
    expect(Object.keys(store().project.lights)).toHaveLength(2);
  });

  it('Backspace also deletes', () => {
    useUiStore.getState().select('light', [a]);
    press('Backspace');
    expect(store().project.lights[a]).toBeUndefined();
  });

  it('arrow keys nudge by 1 cm, or 10 cm with Shift, as one history row each', () => {
    useUiStore.getState().select('light', [a]);
    const rows = store().history.entries.length;
    press('ArrowRight');
    expect(store().project.lights[a]!.position.x).toBe(1010);
    press('ArrowUp', { shiftKey: true });
    expect(store().project.lights[a]!.position.z).toBe(900);
    expect(store().history.entries.length).toBe(rows + 2);
    expect(store().history.entries.at(-1)!.label).toBe('Nudge lamps');
  });

  it('R turns a strip by the rotation step, and Shift+R the other way', () => {
    useUiStore.getState().select('light', [b]);
    press('r');
    expect(store().project.lights[b]!.yaw).toBe(15);
    press('R', { shiftKey: true });
    expect(store().project.lights[b]!.yaw).toBe(0);
  });

  it('R turns a lamp of any kind, one history row', () => {
    useUiStore.getState().select('light', [a]);
    const rows = store().history.entries.length;
    press('r');
    expect(store().project.lights[a]!.yaw).toBe(15);
    expect(store().history.entries.length).toBe(rows + 1);
  });

  it('Escape clears the selection', () => {
    useUiStore.getState().select('light', [a]);
    press('Escape');
    expect(useUiStore.getState().selection.kind).toBe('none');
  });

  it('undo and redo work from the keyboard after an edit', () => {
    useUiStore.getState().select('light', [a]);
    press('ArrowLeft');
    expect(store().project.lights[a]!.position.x).toBe(990);
    press('z', { ctrlKey: true });
    expect(store().project.lights[a]!.position.x).toBe(1000);
    press('z', { ctrlKey: true, shiftKey: true });
    expect(store().project.lights[a]!.position.x).toBe(990);
  });
});
