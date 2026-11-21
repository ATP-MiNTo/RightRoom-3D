import { createEmptyProject } from '@rp/schema';
import { beforeEach, describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { projectBounds } from '../lights/rig';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import {
  CAMERA_UP,
  WALK_EYE_M,
  frameCamera,
  frameTop,
  prepareCamera,
  topDownView,
  walkPose,
} from './cameraRig';

const store = () => useProjectStore.getState();

/** A plain stand-in for the orbit controls: a target and an update that does nothing. */
const controls = () => ({ target: new Vector3(), update: () => undefined });

/** Where a world point lands on screen, in normalised device coordinates. */
const ndc = (cam: PerspectiveCamera, x: number, y: number, z: number) => {
  cam.updateMatrixWorld();
  return new Vector3(x, y, z).project(cam);
};

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
});

/** A 6 m by 3 m room, centre line from (0, 0). */
function wideRoom() {
  drawWall({ x: 0, y: 0 }, { x: 6000, y: 0 }, 100);
  drawWall({ x: 6000, y: 0 }, { x: 6000, y: 3000 }, 100);
  drawWall({ x: 6000, y: 3000 }, { x: 0, y: 3000 }, 100);
  drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
}

describe('topDownView', () => {
  const bounds = { minX: 0, maxX: 8000, minZ: 0, maxZ: 4000, top: 3000 };

  it('stands over the middle of the bounds', () => {
    const v = topDownView(bounds, 50, 1);
    expect(v.x).toBe(4);
    expect(v.z).toBe(2);
  });

  it('fits the wider side for the aspect, measured at the top of the bounds', () => {
    const tan = Math.tan((25 * Math.PI) / 180);
    // square view: the 8 m width decides
    expect(topDownView(bounds, 50, 1).height).toBeCloseTo(3 + 4 / tan, 9);
    // very wide view: the 4 m depth decides
    expect(topDownView(bounds, 50, 4).height).toBeCloseTo(3 + 2 / tan, 9);
    // a zero aspect does not divide by zero
    expect(Number.isFinite(topDownView(bounds, 50, 0).height)).toBe(true);
  });

  it('keeps every corner of the bounds on screen', () => {
    for (const aspect of [0.5, 1, 16 / 9, 3]) {
      const cam = new PerspectiveCamera(50, aspect, 0.1, 200);
      prepareCamera(cam, 'top');
      const v = topDownView(bounds, 50, aspect);
      cam.position.set(v.x, v.height, v.z);
      cam.lookAt(v.x, 0, v.z);
      for (const [x, z] of [
        [0, 0],
        [8, 0],
        [0, 4],
        [8, 4],
      ] as const)
        for (const y of [0, bounds.top / 1000]) {
          const p = ndc(cam, x, y, z);
          expect(Math.abs(p.x)).toBeLessThanOrEqual(1 + 1e-9);
          expect(Math.abs(p.y)).toBeLessThanOrEqual(1 + 1e-9);
        }
    }
  });
});

describe('frameTop', () => {
  it('looks straight down with plan +y pointing down the screen and plan +x to the right', () => {
    wideRoom();
    const cam = new PerspectiveCamera(50, 1.5, 0.1, 200);
    prepareCamera(cam, 'top');
    const c = controls();
    frameTop(cam, c, store().project);
    const dir = cam.getWorldDirection(new Vector3());
    expect(dir.x).toBeCloseTo(0, 9);
    expect(dir.y).toBeCloseTo(-1, 9);
    expect(dir.z).toBeCloseTo(0, 9);
    expect(c.target.toArray()).toEqual([3, 0, 1.5]);
    const centre = ndc(cam, 3, 0, 1.5);
    const south = ndc(cam, 3, 0, 2.5);
    const east = ndc(cam, 4, 0, 1.5);
    expect(south.y).toBeLessThan(centre.y);
    expect(east.x).toBeGreaterThan(centre.x);
    const b = projectBounds(store().project);
    for (const [x, z] of [
      [b.minX, b.minZ],
      [b.maxX, b.maxZ],
    ])
      expect(Math.abs(ndc(cam, x! / 1000, 0, z! / 1000).x)).toBeLessThanOrEqual(1);
  });

  it('works without controls or a lens', () => {
    const cam = new PerspectiveCamera();
    frameTop(cam, null, store().project);
    expect(cam.position.y).toBeGreaterThan(0);
  });
});

describe('frameCamera', () => {
  it('leaves the camera alone with nothing drawn and aims at the plan centre otherwise', () => {
    const cam = new PerspectiveCamera();
    frameCamera(cam, controls(), store().project);
    expect(cam.position.toArray()).toEqual([0, 0, 0]);
    wideRoom();
    const c = controls();
    frameCamera(cam, c, store().project);
    expect(c.target.toArray()).toEqual([3, 0, 1.5]);
  });
});

describe('prepareCamera', () => {
  it('sets the up vector of each mode', () => {
    const cam = new PerspectiveCamera();
    prepareCamera(cam, 'top');
    expect(cam.up.toArray()).toEqual([...CAMERA_UP.top]);
    prepareCamera(cam, 'walk');
    expect(cam.up.toArray()).toEqual([0, 1, 0]);
  });
});

describe('walkPose', () => {
  it('starts in the middle of the largest room, looking along its longer side', () => {
    wideRoom();
    const pose = walkPose(store().project, store().derived.rooms);
    expect(pose.x).toBe(3000);
    expect(pose.y).toBe(1500);
    const cam = new PerspectiveCamera();
    cam.rotation.set(0, pose.yaw, 0, 'YXZ');
    const dir = cam.getWorldDirection(new Vector3());
    expect(dir.x).toBeCloseTo(1, 9);
    expect(dir.z).toBeCloseTo(0, 9);
  });

  it('starts in the middle of the project when there is no room', () => {
    drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    const pose = walkPose(store().project, store().derived.rooms);
    expect(pose).toMatchObject({ x: 2000, y: 0 });
  });

  it('puts the eye at 1600 mm', () => {
    expect(WALK_EYE_M).toBe(1.6);
  });
});
