import { createEmptyProject } from '@rp/schema';
import { WALK_CLEARANCE } from '@rp/geometry';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { addOpening, drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useWalkStore } from '../store/walkStore';
import { walkPose } from './cameraRig';
import { PITCH_LIMIT, WALK_FAST, WALK_SPEED, WalkControls, WalkWorldCache } from './walkControls';

const store = () => useProjectStore.getState();

let frames: FrameRequestCallback[];
let now: number;
let element: HTMLDivElement;
let camera: PerspectiveCamera;
let invalidate: Mock<() => void>;
let walker: WalkControls;

/** Runs the queued animation frame `ms` after the last one. */
const frame = (ms = 100) => {
  now += ms;
  const queued = frames;
  frames = [];
  queued.forEach((f) => f(now));
};

const key = (type: 'keydown' | 'keyup', code: string, init: KeyboardEventInit = {}) => {
  const target = (document.activeElement as HTMLElement | null) ?? document.body;
  const e = new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
};

const pointer = (type: string, init: PointerEventInit) =>
  element.dispatchEvent(
    new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, ...init }),
  );

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  // a 4 m by 3 m room inside, 100 mm walls, centre line from (0, 0)
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3100 }, 100);
  drawWall({ x: 4100, y: 3100 }, { x: 0, y: 3100 }, 100);
  drawWall({ x: 0, y: 3100 }, { x: 0, y: 0 }, 100);
  frames = [];
  now = 1000;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  element = document.createElement('div');
  element.tabIndex = 0;
  document.body.append(element);
  camera = new PerspectiveCamera();
  invalidate = vi.fn<() => void>();
  walker = new WalkControls({ camera, element, invalidate, plan: () => store().project });
  walker.connect();
  walker.place(walkPose(store().project, store().derived.rooms));
});

afterEach(() => {
  walker.dispose();
  element.remove();
  useWalkStore.getState().setHold(0);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('WalkControls', () => {
  it('stands at eye height in the middle of the room, looking along its longer side', () => {
    expect(walker.pos).toEqual({ x: 2050, y: 1550 });
    expect(camera.position.toArray()).toEqual([2.05, 1.6, 1.55]);
    const dir = camera.getWorldDirection(new Vector3());
    expect(dir.x).toBeCloseTo(1, 9);
    expect(invalidate).toHaveBeenCalled();
  });

  it('walks forward while W is held with focus, and only then runs a frame loop', () => {
    element.focus();
    const down = key('keydown', 'KeyW');
    expect(down.defaultPrevented).toBe(true);
    expect(frames).toHaveLength(1);
    frame(100);
    expect(walker.pos.x).toBeCloseTo(2050 + WALK_SPEED * 0.1, 6);
    expect(walker.pos.y).toBeCloseTo(1550, 6);
    key('keyup', 'KeyW');
    const end = vi.fn();
    walker.addEventListener('end', end);
    frame(16);
    expect(frames).toHaveLength(0);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('stops the clearance away from the wall it walks into', () => {
    element.focus();
    key('keydown', 'ArrowUp');
    for (let i = 0; i < 40; i++) frame(100);
    expect(walker.pos.x).toBeCloseTo(4050 - WALK_CLEARANCE, 6);
    key('keyup', 'ArrowUp');
  });

  it('walks faster with Shift, sideways with A and D, and back with S', () => {
    element.focus();
    key('keydown', 'KeyD', { shiftKey: true });
    frame(100);
    // facing +x, right is plan +y
    expect(walker.pos.y).toBeCloseTo(1550 + WALK_SPEED * WALK_FAST * 0.1, 6);
    key('keyup', 'KeyD');
    key('keyup', 'ShiftLeft', { key: 'Shift' });
    frame();
    key('keydown', 'KeyS');
    frame(100);
    expect(walker.pos.x).toBeCloseTo(2050 - WALK_SPEED * 0.1, 6);
    key('keyup', 'KeyS');
  });

  it('takes the keys while the pointer is over the view, and leaves them alone otherwise', () => {
    document.body.focus();
    expect(key('keydown', 'KeyW').defaultPrevented).toBe(false);
    expect(frames).toHaveLength(0);
    element.dispatchEvent(new PointerEvent('pointerenter'));
    expect(key('keydown', 'KeyW').defaultPrevented).toBe(true);
    key('keyup', 'KeyW');
    element.dispatchEvent(new PointerEvent('pointerleave'));
    expect(key('keydown', 'KeyW').defaultPrevented).toBe(false);
  });

  it('ignores keys typed into a field, with a modifier, or that do not walk', () => {
    element.dispatchEvent(new PointerEvent('pointerenter'));
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    expect(key('keydown', 'KeyW').defaultPrevented).toBe(false);
    input.remove();
    element.focus();
    expect(key('keydown', 'KeyW', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(key('keydown', 'KeyQ').defaultPrevented).toBe(false);
    expect(frames).toHaveLength(0);
  });

  it('turns with a primary drag: right turns right, up looks up, and the tilt is held', () => {
    pointer('pointerdown', { button: 0, clientX: 100, clientY: 100 });
    expect(document.activeElement).toBe(element);
    pointer('pointermove', { clientX: 140, clientY: 100 });
    const dir = camera.getWorldDirection(new Vector3());
    // facing +x, a right turn swings towards plan +y (world +z)
    expect(dir.z).toBeGreaterThan(0);
    pointer('pointermove', { clientX: 140, clientY: -2000 });
    expect(walker.pitch).toBeCloseTo(PITCH_LIMIT, 9);
    const end = vi.fn();
    walker.addEventListener('end', end);
    pointer('pointerup', {});
    expect(end).toHaveBeenCalledTimes(1);
    // after the release a move turns nothing
    const yaw = walker.yaw;
    pointer('pointermove', { clientX: 400, clientY: 100 });
    expect(walker.yaw).toBe(yaw);
  });

  it('ignores other buttons and a second finger', () => {
    pointer('pointerdown', { button: 2, clientX: 0, clientY: 0 });
    pointer('pointermove', { clientX: 50, clientY: 0 });
    pointer('pointerdown', { button: 0, isPrimary: false, pointerId: 2, clientX: 0, clientY: 0 });
    pointer('pointermove', { pointerId: 2, clientX: 50, clientY: 0 });
    expect(walker.yaw).toBeCloseTo(-Math.PI / 2, 9);
  });

  it('walks while an on-screen button is held', () => {
    useWalkStore.getState().setHold(1);
    expect(frames).toHaveLength(1);
    frame(100);
    expect(walker.pos.x).toBeCloseTo(2050 + WALK_SPEED * 0.1, 6);
    useWalkStore.getState().setHold(-1);
    frame(100);
    expect(walker.pos.x).toBeCloseTo(2050, 6);
    useWalkStore.getState().setHold(0);
    frame();
    expect(frames).toHaveLength(0);
  });

  it('does nothing while switched off, and lets go of the keys when the window loses focus', () => {
    walker.enabled = false;
    element.focus();
    expect(key('keydown', 'KeyW').defaultPrevented).toBe(false);
    pointer('pointerdown', { button: 0, clientX: 0, clientY: 0 });
    pointer('pointermove', { clientX: 50, clientY: 0 });
    expect(walker.yaw).toBeCloseTo(-Math.PI / 2, 9);
    walker.enabled = true;
    key('keydown', 'KeyW');
    window.dispatchEvent(new Event('blur'));
    frame();
    expect(frames).toHaveLength(0);
  });

  it('walks through a door', () => {
    // a door in the east wall, level with the eye
    const wall = Object.values(store().project.walls).find(
      (w) => store().project.nodes[w.startNodeId]!.pos.x === 4100,
    )!;
    addOpening(wall.id, 1550, 'swingDoor', 'left');
    expect(Object.keys(store().project.openings)).toHaveLength(1);
    element.focus();
    key('keydown', 'KeyW');
    for (let i = 0; i < 40; i++) frame(100);
    expect(walker.pos.x).toBeGreaterThan(4200);
    key('keyup', 'KeyW');
  });

  it('stops listening once disposed', () => {
    walker.dispose();
    element.focus();
    expect(key('keydown', 'KeyW').defaultPrevented).toBe(false);
    walker.connect();
  });
});

describe('WalkWorldCache', () => {
  it('builds the walls again only when the plan changes', () => {
    const cache = new WalkWorldCache();
    const a = cache.get(store().project);
    expect(cache.get(store().project)).toBe(a);
    expect(a.boxes).toHaveLength(4);
    drawWall({ x: 0, y: 1500 }, { x: 2000, y: 1500 }, 100);
    expect(cache.get(store().project)).not.toBe(a);
  });
});
