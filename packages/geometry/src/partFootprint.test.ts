import { describe, expect, it } from 'vitest';
import type { PartShape } from '@rp/schema';
import { partFootprint, shapeFootprint } from './partFootprint';

const at = (shape: PartShape, x = 0, z = 0) => ({ shape, position: { x, y: 100, z } });

describe('partFootprint', () => {
  it('is a rectangle for a box, at the part position', () => {
    const f = partFootprint(at({ kind: 'box', size: { x: 600, y: 50, z: 400 } }, 100, -50));
    expect(f).toEqual({
      kind: 'polygon',
      points: [
        { x: -200, y: -250 },
        { x: 400, y: -250 },
        { x: 400, y: 150 },
        { x: -200, y: 150 },
      ],
    });
  });

  it('is a circle for a cylinder', () => {
    expect(partFootprint(at({ kind: 'cylinder', radius: 300, height: 600 }, 10, 20))).toEqual({
      kind: 'circle',
      cx: 10,
      cy: 20,
      r: 300,
    });
  });

  it('is the L polygon with the notch at +x +z', () => {
    const f = shapeFootprint({
      kind: 'lshape',
      size: { x: 1200, y: 400, z: 1200 },
      cut: { x: 600, y: 600 },
    });
    expect(f.kind).toBe('polygon');
    if (f.kind !== 'polygon') return;
    expect(f.points).toEqual([
      { x: -600, y: -600 },
      { x: 600, y: -600 },
      { x: 600, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 600 },
      { x: -600, y: 600 },
    ]);
  });

  it('falls back to the bounding rectangle for wedges and meshes', () => {
    for (const shape of [
      { kind: 'wedge', size: { x: 200, y: 100, z: 300 } },
      { kind: 'mesh', size: { x: 200, y: 100, z: 300 }, meshId: 'm' },
    ] as unknown as PartShape[]) {
      const f = shapeFootprint(shape);
      expect(f.kind === 'polygon' && f.points[2]).toEqual({ x: 100, y: 150 });
    }
  });
});
