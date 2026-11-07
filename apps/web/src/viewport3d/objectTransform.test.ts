import { describe, expect, it } from 'vitest';
import { Euler, Matrix4, Vector3 } from 'three';
import type { PartShape, Rot3 } from '@rp/schema';
import { toMetres } from '@rp/units';
import { mirrorScale, objectMatrix } from './objectTransform';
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

describe('objectMatrix', () => {
  it('is a plain translate and yaw when not mirrored', () => {
    const m = objectMatrix({ x: 1000, y: 0, z: 2000 }, 0, false);
    expect(new Vector3(1, 0, 0).applyMatrix4(m).toArray()).toEqual([2, 0, 2]);
    expect(m.determinant()).toBeCloseTo(1, 10);
  });

  it.each(shapes)(
    'puts a rotated %s of a mirrored object where the reflection of the original lies',
    (_name, shape) => {
      const position = { x: 1200, y: 0, z: -700 };
      const yaw = 35;
      const plain = objectMatrix(position, yaw, false);
      const mirrored = objectMatrix(position, yaw, true);
      expect(mirrored.determinant()).toBeLessThan(0);

      // reflect across the object's local x axis: undo the object transform, negate x, redo it
      const reflect = plain
        .clone()
        .multiply(new Matrix4().makeScale(-1, 1, 1))
        .multiply(plain.clone().invert());
      const expected = worldVertices(shape, plain).map((v) =>
        new Vector3(...(v as [number, number, number])).applyMatrix4(reflect).toArray(),
      );
      const actual = worldVertices(shape, mirrored);
      expect(actual).toHaveLength(expected.length);
      actual.forEach((v, i) => v.forEach((n, k) => expect(n).toBeCloseTo(expected[i]![k]!, 9)));
    },
  );

  it('shares one constant tuple per mirror state', () => {
    expect(mirrorScale(true)).toBe(mirrorScale(true));
    expect(mirrorScale(false)).toBe(mirrorScale(false));
    expect(mirrorScale(true)).toEqual([-1, 1, 1]);
  });
});
