import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import type { PartShape } from '@rp/schema';
import { partGeometry } from './partGeometry';

const lshape: PartShape = {
  kind: 'lshape',
  size: { x: 800, y: 700, z: 600 },
  cut: { x: 300, y: 200 },
};
const wedge: PartShape = { kind: 'wedge', size: { x: 800, y: 500, z: 400 } };

const vertices = (g: BufferGeometry): string[] => {
  const pos = g.getAttribute('position');
  const seen = new Set<string>();
  for (let i = 0; i < pos.count; i++)
    seen.add([pos.getX(i), pos.getY(i), pos.getZ(i)].map((n) => (n + 0).toFixed(5)).join(','));
  return [...seen].sort();
};

/** Volume from the triangle windings: positive when the faces point outwards. */
function signedVolume(g: BufferGeometry): number {
  const pos = g.getAttribute('position');
  const index = g.getIndex();
  const at = (i: number) => (index ? index.getX(i) : i);
  let v = 0;
  for (let t = 0; t < (index ? index.count : pos.count); t += 3) {
    const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
    const [ax, ay, az] = [pos.getX(a), pos.getY(a), pos.getZ(a)];
    const [bx, by, bz] = [pos.getX(b), pos.getY(b), pos.getZ(b)];
    const [cx, cy, cz] = [pos.getX(c), pos.getY(c), pos.getZ(c)];
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}

const mirrored = (g: BufferGeometry): string[] =>
  vertices(g).map((s) => {
    const [x, y, z] = s.split(',').map(Number);
    return [(0 - x!).toFixed(5), y!.toFixed(5), z!.toFixed(5)]
      .join(',')
      .replace(/^-0\.00000/, '0.00000');
  });

describe('partGeometry with flipX', () => {
  it.each([
    ['lshape', lshape],
    ['wedge', wedge],
  ])('reflects a %s across x = 0 and keeps its faces outward', (_name, shape) => {
    const plain = partGeometry(shape)!;
    const flipped = partGeometry(shape, true)!;
    expect(vertices(flipped)).toEqual(mirrored(plain).sort());
    expect(vertices(flipped)).not.toEqual(vertices(plain));
    expect(signedVolume(plain)).toBeGreaterThan(0);
    expect(signedVolume(flipped)).toBeCloseTo(signedVolume(plain), 8);
  });

  it('leaves symmetric shapes alone', () => {
    const box: PartShape = { kind: 'box', size: { x: 800, y: 700, z: 600 } };
    expect(vertices(partGeometry(box, true)!)).toEqual(vertices(partGeometry(box)!));
    const cylinder: PartShape = { kind: 'cylinder', radius: 100, height: 400 };
    expect(partGeometry(cylinder, true)!.getAttribute('position').count).toBe(
      partGeometry(cylinder)!.getAttribute('position').count,
    );
  });
});
