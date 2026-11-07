import { describe, expect, it } from 'vitest';
import { innerRoom } from './innerPolygon';
import { innerLength, measure, snapToCorners } from './measure';
import { detectRooms } from './rooms';
import { chain } from './testUtils';
import { polyArea } from './types';

describe('innerRoom', () => {
  it('turns a 4100 x 3600 centre rectangle into a 4000 x 3500 room', () => {
    const g = chain([
      [0, 0],
      [4100, 0],
      [4100, 3600],
      [0, 3600],
    ]);
    const [room] = detectRooms(g);
    const inner = innerRoom(g, room!);
    const xs = inner.polygon.map((p) => p.x);
    const ys = inner.polygon.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBe(4000);
    expect(Math.max(...ys) - Math.min(...ys)).toBe(3500);
    expect(Math.abs(polyArea(inner.polygon))).toBe(4000 * 3500);
    const lengths = new Set(room!.wallIds.map((w) => innerLength(g, room!, w)));
    expect(lengths).toEqual(new Set([4000, 3500]));
  });

  it('handles an L-shaped room with a reflex corner', () => {
    const g = chain([
      [0, 0],
      [4000, 0],
      [4000, 2000],
      [2000, 2000],
      [2000, 4000],
      [0, 4000],
    ]);
    const [room] = detectRooms(g);
    const inner = innerRoom(g, room!);
    expect(inner.polygon).toContainEqual({ x: 1950, y: 1950 });
    // centre 2000, convex end -50, reflex end +50
    expect(innerLength(g, room!, 'w2')).toBe(2000);
    expect(innerLength(g, room!, 'w0')).toBe(3900);
    expect(Math.abs(polyArea(inner.polygon))).toBe(11_210_000);
  });

  it('steps where a collinear wall changes thickness', () => {
    const g = chain(
      [
        [0, 0],
        [2000, 0],
        [4000, 0],
        [4000, 3000],
        [0, 3000],
      ],
      100,
    );
    g.walls.w1!.thickness = 200;
    const [room] = detectRooms(g);
    const inner = innerRoom(g, room!);
    expect(inner.polygon).toContainEqual({ x: 2000, y: 50 });
    expect(inner.polygon).toContainEqual({ x: 2000, y: 100 });
  });
});

describe('measure helpers', () => {
  it('measures deltas and snaps to corners', () => {
    expect(measure({ x: 0, y: 0 }, { x: 3, y: 4 })).toEqual({ dx: 3, dy: 4, distance: 5 });
    const corners = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    expect(snapToCorners({ x: 90, y: 10 }, corners, 50)).toEqual({ x: 100, y: 0 });
    expect(snapToCorners({ x: 500, y: 500 }, corners, 50)).toEqual({ x: 500, y: 500 });
  });
});
