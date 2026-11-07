import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, Euler, Matrix4, Vector3 } from 'three';
import type { PartShape, Rot3 } from '@rp/schema';
import { toMetres } from '@rp/units';
import { mirrorScale, objectEuler, objectMatrix } from './objectTransform';
import { partGeometry } from './partGeometry';

const shapes: [string, PartShape][] = [
  ['lshape', { kind: 'lshape', size: { x: 800, y: 700, z: 600 }, cut: { x: 300, y: 200 } }],
  ['wedge', { kind: 'wedge', size: { x: 800, y: 500, z: 400 } }],
];
const rotation: Rot3 = { x: 10, y: 30, z: 20 };
const partPosition = { x: 150, y: 350, z: -80 };

/** World-space vertices of a part inside an object, as rounded strings keyed by vertex order. */
function worldVertices(shape: PartShape, object: Matrix4): number[][] {
  const part = new Matrix4()
    .makeRotationFromEuler(
      new Euler(
        (rotation.x * Math.PI) / 180,
        (rotation.y * Math.PI) / 180,
        (rotation.z * Math.PI) / 180,
        'XYZ',
      ),
    )
    .setPosition(toMetres(partPosition.x), toMetres(partPosition.y), toMetres(partPosition.z));
  const world = object.clone().multiply(part);
  const pos = partGeometry(shape)!.getAttribute('position');
  const out: number[][] = [];
  for (let i = 0; i < pos.count; i++) {
    const v = new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(world);
    out.push([v.x, v.y, v.z]);
  }
  return out;
}

const noLean: Rot3 = { x: 0, y: 0, z: 0 };

describe('objectMatrix', () => {
  it('is a plain translate and yaw when not mirrored', () => {
    const m = objectMatrix({ x: 1000, y: 0, z: 2000 }, noLean, false);
    expect(new Vector3(1, 0, 0).applyMatrix4(m).toArray()).toEqual([2, 0, 2]);
    expect(m.determinant()).toBeCloseTo(1, 10);
  });

  it('swivels about the world vertical after the lean', () => {
    // a point straight above the origin, tilted 90 degrees about x, then swivelled 90 degrees
    const m = objectMatrix({ x: 0, y: 0, z: 0 }, { x: 90, y: 90, z: 0 }, false);
    const p = new Vector3(0, 1, 0).applyMatrix4(m);
    // tilt lays +y onto +z; the swivel then turns +z towards +x
    expect(p.x).toBeCloseTo(1, 9);
    expect(p.y).toBeCloseTo(0, 9);
    expect(p.z).toBeCloseTo(0, 9);
  });

  it('turns a pivot the other way when mirrored', () => {
    expect(objectEuler({ x: 5, y: 10, z: 20 }, true).z).toBeCloseTo(
      -objectEuler({ x: 5, y: 10, z: 20 }, false).z,
      12,
    );
    expect(objectEuler({ x: 5, y: 10, z: 20 }, true).order).toBe('YXZ');
  });

  it.each([
    ['yaw only', { x: 0, y: 35, z: 0 }],
    ['tilt, swivel and pivot', { x: 12, y: 35, z: 25 }],
  ] as [string, Rot3][])(
    'puts a rotated part of a mirrored object, with %s, where the reflection of the original lies',
    (_label, rot) => {
      for (const [, shape] of shapes) {
        const position = { x: 1200, y: 0, z: -700 };
        const plain = objectMatrix(position, rot, false);
        const mirrored = objectMatrix(position, rot, true);
        expect(mirrored.determinant()).toBeLessThan(0);

        // reflect across the vertical plane through the origin along local x, in the swivel frame
        const frame = objectMatrix(position, { x: 0, y: rot.y, z: 0 }, false);
        const reflect = frame
          .clone()
          .multiply(new Matrix4().makeScale(-1, 1, 1))
          .multiply(frame.clone().invert());
        const expected = worldVertices(shape, plain).map((v) =>
          new Vector3(...(v as [number, number, number])).applyMatrix4(reflect).toArray(),
        );
        const actual = worldVertices(shape, mirrored);
        expect(actual).toHaveLength(expected.length);
        actual.forEach((v, i) => v.forEach((n, k) => expect(n).toBeCloseTo(expected[i]![k]!, 9)));
      }
    },
  );

  it('gives a mirrored, pivoted object the world box of the reflected one', () => {
    // a box 400 wide whose centre sits 300 to the right of the origin, leaning 30 degrees
    const geometry = new BoxGeometry(0.4, 0.6, 0.2).translate(0.3, 0.3, 0);
    const rot: Rot3 = { x: 0, y: 0, z: 30 };
    const world = (mirrorX: boolean) => {
      const g = geometry.clone().applyMatrix4(objectMatrix({ x: 0, y: 0, z: 0 }, rot, mirrorX));
      return new Box3().setFromBufferAttribute(g.getAttribute('position') as never);
    };
    const plain = world(false);
    const mirrored = world(true);
    // the reflection across the x = 0 plane swaps and negates the x range
    expect(mirrored.min.x).toBeCloseTo(-plain.max.x, 9);
    expect(mirrored.max.x).toBeCloseTo(-plain.min.x, 9);
    expect(mirrored.min.y).toBeCloseTo(plain.min.y, 9);
    expect(mirrored.max.y).toBeCloseTo(plain.max.y, 9);
    expect(mirrored.min.z).toBeCloseTo(plain.min.z, 9);
    // and it leans towards -x, away from where the unmirrored one leans
    expect(mirrored.min.x).toBeLessThan(0);
    expect(plain.max.x).toBeGreaterThan(0);
  });

  it('shares one constant tuple per mirror state', () => {
    expect(mirrorScale(true)).toBe(mirrorScale(true));
    expect(mirrorScale(false)).toBe(mirrorScale(false));
    expect(mirrorScale(true)).toEqual([-1, 1, 1]);
  });
});
