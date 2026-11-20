import { act, cleanup, render } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOUSE, PerspectiveCamera, Vector3 } from 'three';

interface ThreeState {
  camera: unknown;
  controls: unknown;
  element: unknown;
  invalidate: () => void;
  set: (s: { controls: unknown }) => void;
}

const three: ThreeState = vi.hoisted(() => ({
  camera: null,
  controls: null,
  element: null,
  invalidate: () => undefined,
  set: () => undefined,
}));
const orbit = vi.hoisted(() => ({
  renders: [] as { props: Record<string, unknown>; up: number[] }[],
}));

vi.mock('@react-three/fiber', () => ({
  useThree: (select: (s: unknown) => unknown) =>
    select({
      camera: three.camera,
      controls: three.controls,
      invalidate: three.invalidate,
      events: { connected: three.element },
      gl: { domElement: three.element },
      set: three.set,
      get: () => ({ controls: three.controls }),
    }),
}));
vi.mock('@react-three/drei', () => ({
  OrbitControls: (props: Record<string, unknown>) => {
    const cam = three.camera as PerspectiveCamera;
    orbit.renders.push({ props, up: cam.up.toArray() });
    return null;
  },
}));

import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { CameraControls, CameraFit } from './Cameras';
import { WalkControls } from './walkControls';

const store = () => useProjectStore.getState();
const target = () => ({ target: new Vector3(), update: () => undefined });

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  drawWall({ x: 0, y: 0 }, { x: 6000, y: 0 }, 100);
  drawWall({ x: 6000, y: 0 }, { x: 6000, y: 3000 }, 100);
  drawWall({ x: 6000, y: 3000 }, { x: 0, y: 3000 }, 100);
  drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
  three.camera = new PerspectiveCamera(50, 1.5, 0.1, 200);
  three.controls = null;
  three.element = document.createElement('div');
  three.invalidate = vi.fn();
  three.set = vi.fn();
  orbit.renders = [];
  useUiStore.setState({ cameraMode: 'orbit' });
});

afterEach(() => cleanup());

describe('CameraControls', () => {
  it('sets the up vector before the controls of a new mode are made', () => {
    render(<CameraControls />);
    expect(orbit.renders.at(-1)!.props).toMatchObject({
      makeDefault: true,
      enableDamping: false,
      target: [2, 0, 2],
    });
    expect(orbit.renders.at(-1)!.props.enableRotate).toBeUndefined();
    act(() => useUiStore.getState().setCameraMode('top'));
    const top = orbit.renders.at(-1)!;
    expect(top.up).toEqual([0, 0, -1]);
    expect(top.props).toMatchObject({
      enableRotate: false,
      screenSpacePanning: true,
      mouseButtons: { LEFT: MOUSE.PAN },
    });
    act(() => useUiStore.getState().setCameraMode('orbit'));
    expect(orbit.renders.at(-1)!.up).toEqual([0, 1, 0]);
  });

  it('hands the scene walk controls while walking, and takes them back after', () => {
    const before = { enabled: true };
    three.controls = before;
    render(<CameraControls />);
    const count = orbit.renders.length;
    act(() => useUiStore.getState().setCameraMode('walk'));
    expect(orbit.renders).toHaveLength(count);
    const set = three.set as ReturnType<typeof vi.fn>;
    const walk = (set.mock.calls.at(-1)![0] as { controls: unknown }).controls;
    expect(walk).toBeInstanceOf(WalkControls);
    act(() => useUiStore.getState().setCameraMode('orbit'));
    expect(set.mock.calls.at(-1)![0]).toEqual({ controls: before });
  });
});

describe('CameraFit', () => {
  it('frames the orbit view on the plan when the controls arrive', () => {
    const c = target();
    three.controls = c;
    render(<CameraFit />);
    expect(c.target.toArray()).toEqual([3, 0, 1.5]);
    expect(three.invalidate).toHaveBeenCalled();
  });

  it('frames the top view straight down, and again when a project loads', () => {
    useUiStore.setState({ cameraMode: 'top' });
    const cam = three.camera as PerspectiveCamera;
    cam.up.set(0, 0, -1);
    three.controls = target();
    render(<CameraFit />);
    expect(cam.getWorldDirection(new Vector3()).y).toBeCloseTo(-1, 9);
    const high = cam.position.y;
    cam.position.set(0, 1, 0);
    act(() => store().loadProject(createEmptyProject('Empty')));
    // nothing drawn: the fallback box is framed
    expect(cam.position.y).toBeGreaterThan(1);
    expect(cam.position.y).not.toBe(high);
  });

  it('stands the walker in the largest room', () => {
    const cam = three.camera as PerspectiveCamera;
    const walk = new WalkControls({
      camera: cam,
      element: document.createElement('div'),
      invalidate: () => undefined,
      plan: () => store().project,
    });
    three.controls = walk;
    render(<CameraFit />);
    expect(walk.pos).toEqual({ x: 3000, y: 1500 });
    expect(cam.position.y).toBeCloseTo(1.6, 9);
  });

  it('waits while there are no controls', () => {
    render(<CameraFit />);
    expect(three.invalidate).not.toHaveBeenCalled();
  });
});
