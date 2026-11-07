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

describe('partGeometry', () => {
  it.each([
    ['lshape', lshape],
    ['wedge', wedge],
  ])('builds a %s with outward faces and the right volume', (_name, shape) => {
    const g = partGeometry(shape)!;
    expect(signedVolume(g)).toBeGreaterThan(0);
    expect(vertices(g).length).toBeGreaterThan(0);
  });

  it('builds the l-shape from its outline and the wedge from its triangle', () => {
    expect(signedVolume(partGeometry(lshape)!)).toBeCloseTo((0.8 * 0.6 - 0.3 * 0.2) * 0.7, 6);
    expect(signedVolume(partGeometry(wedge)!)).toBeCloseTo((0.8 * 0.5 * 0.4) / 2, 6);
  });

  it('has no geometry for mesh parts', () => {
    expect(partGeometry({ kind: 'mesh', assetId: 'a', size: { x: 1, y: 1, z: 1 } })).toBeNull();
  });
});
