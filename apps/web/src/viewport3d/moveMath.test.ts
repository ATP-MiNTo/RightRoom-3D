import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, Ray, Raycaster, Scene, Vector3 } from 'three';
import { elevationFromRay, pickObject, rayToFloor } from './moveMath';

const ray = (from: [number, number, number], to: [number, number, number]) =>
  new Ray(new Vector3(...from), new Vector3(...to).sub(new Vector3(...from)).normalize());

describe('rayToFloor', () => {
  it('maps the hit to plan mm, with world z as plan y', () => {
    const hit = rayToFloor(ray([0, 5, 0], [2, 0, 3]), 0)!;
    expect(hit.x).toBeCloseTo(2000, 6);
    expect(hit.y).toBeCloseTo(3000, 6);
  });

  it('intersects the plane at the given elevation', () => {
    // the ray crosses y = 0.5 m halfway down
    const hit = rayToFloor(ray([0, 1, 0], [4, 0, 2]), 500)!;
    expect(hit.x).toBeCloseTo(2000, 6);
    expect(hit.y).toBeCloseTo(1000, 6);
  });

  it('gives null for a ray that is parallel to the plane or points away from it', () => {
    expect(rayToFloor(ray([0, 1, 0], [5, 1, 0]), 0)).toBeNull();
    expect(rayToFloor(ray([0, 1, 0], [1, 3, 0]), 0)).toBeNull();
  });
});

describe('elevationFromRay', () => {
  const grab = new Vector3(2, 0.4, 3);
  // the camera looks along -z, so the plane through the grab point is the one at z = 3
  const facing = new Vector3(0, -0.3, -1);

  it('is the start elevation when the pointer is still on the grab point', () => {
    const e = elevationFromRay(ray([2, 3, 8], [2, 0.4, 3]), grab, facing, 100)!;
    expect(e).toBeCloseTo(100, 6);
  });

  it('adds the rise of the pointer above the grab point, in mm', () => {
    const e = elevationFromRay(ray([2, 3, 8], [2, 0.9, 3]), grab, facing, 100)!;
    expect(e).toBeCloseTo(600, 6);
    const down = elevationFromRay(ray([2, 3, 8], [2, 0.1, 3]), grab, facing, 100)!;
    expect(down).toBeCloseTo(-200, 6);
  });

  it('ignores the sideways part of the pointer motion', () => {
    const e = elevationFromRay(ray([2, 3, 8], [4.5, 0.9, 3]), grab, facing, 0)!;
    expect(e).toBeCloseTo(500, 6);
  });

  it('gives null when the camera looks straight down or the ray is parallel to the plane', () => {
    expect(
      elevationFromRay(ray([2, 3, 8], [2, 0.9, 3]), grab, new Vector3(0, -1, 0), 0),
    ).toBeNull();
    expect(
      elevationFromRay(
        ray([2, 3, 8], [2, 3, 3]).set(new Vector3(0, 1, 0), new Vector3(1, 0, 0)),
        grab,
        facing,
        0,
      ),
    ).toBeNull();
  });
});

describe('pickObject', () => {
  const group = (x: number) => {
    const g = new Group();
    g.position.set(x, 0, 0);
    g.add(new Mesh(new BoxGeometry(1, 1, 1)));
    return g;
  };

  it('returns the nearest object under the ray, with the point hit', () => {
    const scene = new Scene();
    const near = group(0);
    const far = group(0);
    far.position.z = -5;
    scene.add(near, far);
    const rc = new Raycaster(new Vector3(0, 0, 5), new Vector3(0, 0, -1));
    const hit = pickObject(
      rc,
      new Map([
        ['far', far],
        ['near', near],
      ]),
    )!;
    expect(hit.id).toBe('near');
    expect(hit.point.z).toBeCloseTo(0.5, 6);
  });

  it('skips a group that is not in the scene and misses empty space', () => {
    const detached = group(0);
    const rc = new Raycaster(new Vector3(0, 0, 5), new Vector3(0, 0, -1));
    expect(pickObject(rc, new Map([['gone', detached]]))).toBeNull();
    const scene = new Scene();
    const g = group(10);
    scene.add(g);
    expect(pickObject(rc, new Map([['away', g]]))).toBeNull();
  });
});
