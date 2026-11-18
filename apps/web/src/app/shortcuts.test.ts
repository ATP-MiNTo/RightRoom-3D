import { afterEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { escapeKey, installShortcuts, shortcutsInstalled } from './shortcuts';

const pressW = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));

afterEach(() => useUiStore.getState().setTool('select'));

describe('installShortcuts', () => {
  it('keeps listening until the last owner is released', () => {
    const a = installShortcuts();
    const b = installShortcuts();
    expect(shortcutsInstalled()).toBe(true);

    a();
    expect(shortcutsInstalled()).toBe(true);
    pressW();
    expect(useUiStore.getState().tool).toBe('wall');

    useUiStore.getState().setTool('select');
    b();
    expect(shortcutsInstalled()).toBe(false);
    pressW();
    expect(useUiStore.getState().tool).toBe('select');
  });

  it('ignores a repeated cleanup', () => {
    const a = installShortcuts();
    const b = installShortcuts();
    a();
    a();
    expect(shortcutsInstalled()).toBe(true);
    b();
    expect(shortcutsInstalled()).toBe(false);
  });
});

describe('a selected room', () => {
  const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));

  const drawRoom = () => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
    drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
    drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
    const id = Object.keys(useProjectStore.getState().project.rooms)[0]!;
    useUiStore.getState().select('room', [id]);
    return id;
  };

  it('is left alone by Delete and Backspace, and every wall stays', () => {
    const release = installShortcuts();
    const id = drawRoom();
    const before = useProjectStore.getState().project;
    press('Delete');
    press('Backspace');
    expect(useProjectStore.getState().project).toBe(before);
    expect(Object.keys(useProjectStore.getState().project.walls)).toHaveLength(4);
    expect(useUiStore.getState().selection.ids).toEqual([id]);
    release();
  });

  it('is cleared by Escape', () => {
    const release = installShortcuts();
    drawRoom();
    press('Escape');
    expect(useUiStore.getState().selection.kind).toBe('none');
    release();
  });

  it('clears a ceiling room scope on Escape', () => {
    const release = installShortcuts();
    const id = drawRoom();
    useUiStore.getState().setTool('ceiling');
    useUiStore.getState().setCeilingScope(id);
    press('Escape');
    expect(useUiStore.getState().ceilingScope).toBeNull();
    release();
  });
});

describe('escapeKey and the object armed for moving in 3D', () => {
  it('disarms the object first and keeps the selection, then steps the selection back', () => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    useUiStore.getState().armObject('o1');
    escapeKey();
    expect(useUiStore.getState().armedObject).toBeNull();
    expect(useUiStore.getState().selection.ids).toEqual(['o1']);
    escapeKey();
    expect(useUiStore.getState().selection.ids).toEqual([]);
  });
});

describe('the lamp armed for moving in 3D', () => {
  it('is armed with its selection, replaces an armed object, and Escape disarms it first', () => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    const ui = useUiStore.getState();
    ui.armObject('o1');
    ui.armLight('l1');
    expect(useUiStore.getState()).toMatchObject({
      armedLight: 'l1',
      armedObject: null,
      selection: { kind: 'light', ids: ['l1'] },
    });
    escapeKey();
    expect(useUiStore.getState().armedLight).toBeNull();
    expect(useUiStore.getState().selection.ids).toEqual(['l1']);
    escapeKey();
    expect(useUiStore.getState().selection.ids).toEqual([]);
  });

  it('is disarmed by selecting anything else, by a tool change and by clearing', () => {
    const ui = useUiStore.getState();
    ui.armLight('l1');
    ui.select('light', ['l1', 'l2']);
    expect(useUiStore.getState().armedLight).toBeNull();
    ui.armLight('l1');
    ui.select('light', ['l1']);
    expect(useUiStore.getState().armedLight).toBe('l1');
    ui.setTool('wall');
    expect(useUiStore.getState().armedLight).toBeNull();
    ui.armLight('l1');
    ui.clearSelection();
    expect(useUiStore.getState().armedLight).toBeNull();
    ui.armLight('l1');
    ui.select('object', ['o1']);
    expect(useUiStore.getState().armedLight).toBeNull();
    ui.setTool('select');
  });
});
