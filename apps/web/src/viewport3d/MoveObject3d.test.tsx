import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Scene } from 'three';
import { createEmptyProject } from '@rp/schema';

const three = vi.hoisted(() => {
  const state: { element: HTMLElement; camera: unknown; controls: { enabled: boolean } } = {
    element: document.createElement('div'),
    camera: null,
    controls: { enabled: true },
  };
  return state;
});

vi.mock('@react-three/fiber', () => ({
  useThree: (select: (s: unknown) => unknown) =>
    select({
      gl: { domElement: three.element },
      camera: three.camera,
      get: () => ({ controls: three.controls }),
      invalidate: () => undefined,
    }),
}));

import { addPreset, groupObjects, updateObject } from '../objects/actions';
import { escapeKey } from '../app/shortcuts';
import { drawWall } from '../store/actions';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { MoveObject3d } from './MoveObject3d';
import { objectGroups } from './ObjectMesh';

const store = () => useProjectStore.getState();
const ui = () => useUiStore.getState();

/** The camera looks down at the middle of the room from the south, as the orbit view does. */
function makeCamera(): PerspectiveCamera {
  const cam = new PerspectiveCamera(50, 800 / 600, 0.1, 100);
  cam.position.set(2, 4, 6);
  cam.lookAt(2, 0, 1.8);
  cam.updateMatrixWorld();
  return cam;
}

/** Puts a box where the object stands, so the raycast has something to hit. */
function showObject(id: string, scene: Scene): Group {
  const o = store().project.objects[id]!;
  const g = new Group();
  g.position.set(o.position.x / 1000, o.position.y / 1000, o.position.z / 1000);
  const m = new Mesh(new BoxGeometry(0.8, 0.72, 0.6));
  m.position.y = 0.36;
  g.add(m);
  scene.add(g);
  objectGroups.set(id, g);
  return g;
}

const fire = (type: string, init: PointerEventInit & { pointerId?: number } = {}) => {
  const ev = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, ...init });
  act(() => void three.element.dispatchEvent(ev));
  return ev;
};
const dbl = (x: number, y: number) =>
  act(
    () =>
      void three.element.dispatchEvent(
        new MouseEvent('dblclick', { clientX: x, clientY: y, bubbles: true }),
      ),
  );

// the box centre is at the middle of the 800 x 600 canvas
const CENTRE = { clientX: 400, clientY: 300 };

let id: string;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  useUiStore.setState({ tool: 'select', armedObject: null, message: '' });
  ui().clearSelection();
  useDragStore.getState().clear();
  three.element = document.createElement('div');
  three.element.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
  three.camera = makeCamera();
  three.controls.enabled = true;
  id = addPreset('cabinet', 2000, 1800)!;
  objectGroups.clear();
  showObject(id, new Scene());
  render(<MoveObject3d />);
});

afterEach(() => {
  cleanup();
  objectGroups.clear();
});

describe('arming an object for moving', () => {
  it('arms and selects an object on double-click, and ignores a double-click on empty space', () => {
    dbl(5, 5);
    expect(ui().armedObject).toBeNull();
    dbl(CENTRE.clientX, CENTRE.clientY);
    expect(ui().armedObject).toBe(id);
    expect(ui().selection).toMatchObject({ kind: 'object', ids: [id] });
  });

  it('does nothing in another tool', () => {
    ui().setTool('wall');
    dbl(CENTRE.clientX, CENTRE.clientY);
    expect(ui().armedObject).toBeNull();
  });

  it('arms the group when a member is double-clicked', () => {
    const other = addPreset('box', 3500, 500)!;
    const g = groupObjects([id, other])!;
    dbl(CENTRE.clientX, CENTRE.clientY);
    expect(ui().armedObject).toBe(g);
  });

  it.each([
    ['selecting something else', () => ui().select('wall', ['w'])],
    ['clearing the selection', () => ui().clearSelection()],
    ['choosing another tool', () => ui().setTool('wall')],
    ['adding to the selection', () => ui().toggleSelect('object', 'other')],
  ])('disarms by %s', (_label, act_) => {
    dbl(CENTRE.clientX, CENTRE.clientY);
    expect(ui().armedObject).toBe(id);
    act(act_);
    expect(ui().armedObject).toBeNull();
  });

  it('stays armed when the same object is selected again', () => {
    dbl(CENTRE.clientX, CENTRE.clientY);
    act(() => ui().select('object', [id]));
    expect(ui().armedObject).toBe(id);
  });

  it('disarms with the second Escape, keeping the selection', () => {
    dbl(CENTRE.clientX, CENTRE.clientY);
    act(() => escapeKey());
    expect(ui().armedObject).toBeNull();
    expect(ui().selection.ids).toEqual([id]);
  });
});

describe('dragging the armed object', () => {
  const arm = () => dbl(CENTRE.clientX, CENTRE.clientY);
  const pos = () => store().project.objects[id]!.position;

  it('leaves the camera to orbit when nothing is armed, or the press misses the object', () => {
    fire('pointerdown', { ...CENTRE, button: 0 });
    expect(three.controls.enabled).toBe(true);
    arm();
    fire('pointerdown', { clientX: 5, clientY: 5, button: 0 });
    expect(three.controls.enabled).toBe(true);
  });

  it('stops the orbit on a press on the armed object and gives it back on release', () => {
    arm();
    fire('pointerdown', { ...CENTRE, button: 0 });
    expect(three.controls.enabled).toBe(false);
    fire('pointerup', { ...CENTRE });
    expect(three.controls.enabled).toBe(true);
  });

  it('moves over the floor and commits once on release', () => {
    arm();
    const before = store().history.cursor;
    const start = { ...pos() };
    fire('pointerdown', { ...CENTRE, button: 0 });
    fire('pointermove', { clientX: 440, clientY: 300 });
    fire('pointermove', { clientX: 480, clientY: 300 });
    expect(useDragStore.getState().objectPositions[id]!.x).toBeGreaterThan(start.x);
    expect(store().history.cursor).toBe(before);
    fire('pointerup', { clientX: 480, clientY: 300 });
    expect(store().history.cursor).toBe(before + 1);
    expect(pos().x).toBeGreaterThan(start.x);
    expect(pos().z).toBeCloseTo(start.z, -1);
    expect(pos().y).toBe(0);
    expect(useDragStore.getState().objectPositions).toEqual({});
    expect(three.controls.enabled).toBe(true);
  });

  it('does not move on a press with less than a few pixels of travel', () => {
    arm();
    const before = store().history.cursor;
    fire('pointerdown', { ...CENTRE, button: 0 });
    fire('pointermove', { clientX: 402, clientY: 301 });
    fire('pointerup', { clientX: 402, clientY: 301 });
    expect(store().history.cursor).toBe(before);
  });

  it('raises the object on a Shift-drag upwards, and keeps it where it was over the floor', () => {
    arm();
    const before = store().history.cursor;
    const start = { ...pos() };
    fire('pointerdown', { ...CENTRE, button: 0, shiftKey: true });
    fire('pointermove', { clientX: 400, clientY: 240 });
    fire('pointerup', { clientX: 400, clientY: 240 });
    expect(store().history.cursor).toBe(before + 1);
    expect(pos().y).toBeGreaterThan(100);
    expect(pos().x).toBe(start.x);
    expect(pos().z).toBe(start.z);
  });

  it('never lowers an upright object below the floor on a Shift-drag downwards', () => {
    arm();
    const before = store().history.cursor;
    fire('pointerdown', { ...CENTRE, button: 0, shiftKey: true });
    fire('pointermove', { clientX: 400, clientY: 380 });
    fire('pointerup', { clientX: 400, clientY: 380 });
    expect(pos().y).toBe(0);
    expect(store().history.cursor).toBe(before);
  });

  it('abandons a drag on the first Escape and disarms on the second', () => {
    arm();
    const before = store().history.cursor;
    const start = { ...pos() };
    fire('pointerdown', { ...CENTRE, button: 0 });
    fire('pointermove', { clientX: 480, clientY: 300 });
    expect(useDragStore.getState().objectPositions[id]).toBeDefined();
    act(() => escapeKey());
    expect(useDragStore.getState().objectPositions).toEqual({});
    expect(three.controls.enabled).toBe(true);
    expect(ui().armedObject).toBe(id);
    fire('pointerup', { clientX: 480, clientY: 300 });
    expect(store().history.cursor).toBe(before);
    expect(pos()).toEqual(start);
    act(() => escapeKey());
    expect(ui().armedObject).toBeNull();
  });

  it('says the object is locked and leaves the camera alone', () => {
    updateObject(id, { locked: true });
    arm();
    fire('pointerdown', { ...CENTRE, button: 0 });
    expect(ui().message).toBe('This object is locked');
    expect(three.controls.enabled).toBe(true);
  });

  it('ignores other buttons', () => {
    arm();
    fire('pointerdown', { ...CENTRE, button: 2 });
    expect(three.controls.enabled).toBe(true);
  });
});
