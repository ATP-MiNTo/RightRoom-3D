import { describe, expect, it } from 'vitest';
import type { AxisRule } from '@rp/schema';
import { AabbGridIndex, type Aabb } from './aabbIndex';
import {
  aabbToOBB,
  collisionFlags,
  footprintOBB,
  obbBounds,
  obbOverlap,
  swingZone,
  type PlacedItem,
} from './collision';
import { scaleFromTarget } from './glbScale';
import { resolveResize, type PartIn } from './resize';
import { ALL_HELPERS_OFF, DEFAULT_HELPERS, snapPosition, type SnapNeighbour } from './snap';

const stretch: AxisRule = { mode: 'stretch', anchor: 'min' };
const fixed = (anchor: AxisRule['anchor']): AxisRule => ({ mode: 'fixed', anchor });

function cabinet(): PartIn[] {
  const leg = (
    id: string,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    a: AxisRule['anchor'],
  ): PartIn => ({
    id,
    box: { x: { min: x0, max: x1 }, y: { min: 0, max: 100 }, z: { min: z0, max: z1 } },
    resize: { x: fixed(a), y: fixed('min'), z: fixed(a === 'min' ? 'min' : 'max') },
  });
  const door = (id: string, x0: number, x1: number): PartIn => ({
    id,
    box: { x: { min: x0, max: x1 }, y: { min: 120, max: 690 }, z: { min: 296, max: 300 } },
    resize: { x: stretch, y: stretch, z: fixed('max') },
    splitGroup: 'doors',
  });
  return [
    {
      id: 'carcass',
      box: { x: { min: -400, max: 400 }, y: { min: 100, max: 700 }, z: { min: -300, max: 296 } },
      resize: { x: stretch, y: stretch, z: stretch },
    },
    {
      id: 'top',
      box: { x: { min: -400, max: 400 }, y: { min: 700, max: 720 }, z: { min: -300, max: 300 } },
      resize: { x: stretch, y: fixed('max'), z: stretch },
    },
    leg('legFL', -400, -350, 250, 300, 'min'),
    leg('legFR', 350, 400, 250, 300, 'max'),
    leg('legBL', -400, -350, -300, -250, 'min'),
    leg('legBR', 350, 400, -300, -250, 'max'),
    door('doorL', -396, -2),
    door('doorR', 2, 396),
  ];
}

describe('resolveResize: cabinet from 80 to 120 cm', () => {
  const r = resolveResize(cabinet(), { w: 800, d: 600, h: 720 }, { w: 1200, d: 600, h: 720 });
  const w = (id: string) => r.parts[id]!.x.max - r.parts[id]!.x.min;

  it('stretches the carcass and top with the new width', () => {
    expect(r.parts.carcass!.x).toEqual({ min: -600, max: 600 });
    expect(r.parts.top!.x).toEqual({ min: -600, max: 600 });
  });

  it('keeps every leg 50 mm wide at its corner', () => {
    for (const id of ['legFL', 'legFR', 'legBL', 'legBR']) expect(w(id)).toBe(50);
    expect(r.parts.legFL!.x.min).toBe(-600);
    expect(r.parts.legBL!.x.min).toBe(-600);
    expect(r.parts.legFR!.x.max).toBe(600);
    expect(r.parts.legBR!.x.max).toBe(600);
  });

  it('splits the stretched span between the two doors and keeps the gap', () => {
    expect(w('doorL')).toBeCloseTo(w('doorR'), 9);
    expect(r.parts.doorR!.x.min - r.parts.doorL!.x.max).toBeCloseTo(4, 9);
    expect(r.parts.doorL!.x.min).toBeCloseTo(-594, 9);
    expect(r.parts.doorR!.x.max).toBeCloseTo(594, 9);
    expect(w('doorL')).toBeCloseTo(592, 9);
  });

  it('leaves untouched axes alone', () => {
    expect(r.parts.legFL!.z).toEqual({ min: 250, max: 300 });
    expect(r.parts.top!.y).toEqual({ min: 700, max: 720 });
    expect(r.warnings).toEqual([]);
  });
});

describe('resolveResize: edge cases', () => {
  const base = (rule: AxisRule, extra: Partial<PartIn> = {}): PartIn => ({
    id: 'p',
    box: { x: { min: -50, max: 50 }, y: { min: 0, max: 100 }, z: { min: -50, max: 50 } },
    resize: { x: rule, y: rule, z: rule },
    ...extra,
  });

  it('keeps a centred fixed part centred', () => {
    const r = resolveResize(
      [base(fixed('center'))],
      { w: 100, d: 100, h: 100 },
      { w: 500, d: 100, h: 300 },
    );
    expect(r.parts.p!.x).toEqual({ min: -50, max: 50 });
    expect(r.parts.p!.y).toEqual({ min: 100, max: 200 });
  });

  it('clamps a fixed part that no longer fits and warns', () => {
    const r = resolveResize(
      [base(fixed('min'))],
      { w: 100, d: 100, h: 100 },
      { w: 40, d: 100, h: 100 },
    );
    expect(r.parts.p!.x.max - r.parts.p!.x.min).toBe(40);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it('never lets a fixed part collapse below 1 mm', () => {
    const tiny = base(fixed('min'), {
      box: { x: { min: -50, max: -50 }, y: { min: 0, max: 100 }, z: { min: -50, max: 50 } },
    });
    const r = resolveResize([tiny], { w: 100, d: 100, h: 100 }, { w: 200, d: 100, h: 100 });
    expect(r.parts.p!.x.max - r.parts.p!.x.min).toBe(1);
  });

  it('ignores a split group that contains a fixed member', () => {
    const a = base(stretch, { id: 'a', splitGroup: 'g' });
    const b = base(fixed('min'), { id: 'b', splitGroup: 'g' });
    const r = resolveResize([a, b], { w: 100, d: 100, h: 100 }, { w: 200, d: 100, h: 100 });
    expect(r.warnings.some((s) => s.includes('split group'))).toBe(true);
  });

  it('treats a one-member group as a plain stretch', () => {
    const r = resolveResize(
      [base(stretch, { splitGroup: 'g' })],
      { w: 100, d: 100, h: 100 },
      { w: 200, d: 100, h: 100 },
    );
    expect(r.parts.p!.x).toEqual({ min: -100, max: 100 });
  });

  it('survives a zero old extent', () => {
    const r = resolveResize([base(stretch)], { w: 0, d: 100, h: 100 }, { w: 200, d: 100, h: 100 });
    expect(Number.isFinite(r.parts.p!.x.min)).toBe(true);
  });
});

describe('AabbGridIndex', () => {
  const overlaps = (a: Aabb, b: Aabb) =>
    a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;

  it('matches a brute-force scan on 300 random boxes', () => {
    let seed = 42;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const index = new AabbGridIndex();
    const boxes: Record<string, Aabb> = {};
    for (let i = 0; i < 300; i++) {
      const x = rnd() * 20_000 - 5000;
      const y = rnd() * 20_000 - 5000;
      boxes[`b${i}`] = { minX: x, minY: y, maxX: x + rnd() * 2500, maxY: y + rnd() * 2500 };
      index.set(`b${i}`, boxes[`b${i}`]!);
    }
    for (let q = 0; q < 40; q++) {
      const x = rnd() * 20_000 - 5000;
      const y = rnd() * 20_000 - 5000;
      const query = { minX: x, minY: y, maxX: x + rnd() * 3000, maxY: y + rnd() * 3000 };
      const expected = Object.keys(boxes)
        .filter((id) => overlaps(boxes[id]!, query))
        .sort();
      expect(index.query(query).sort()).toEqual(expected);
    }
  });

  it('moves and removes entries', () => {
    const index = new AabbGridIndex();
    index.set('a', { minX: 0, minY: 0, maxX: 10, maxY: 10 });
    index.set('a', { minX: 5000, minY: 5000, maxX: 5010, maxY: 5010 });
    expect(index.query({ minX: 0, minY: 0, maxX: 100, maxY: 100 })).toEqual([]);
    expect(index.query({ minX: 4990, minY: 4990, maxX: 5000, maxY: 5000 })).toEqual(['a']);
    expect(index.get('a')?.minX).toBe(5000);
    expect(index.size).toBe(1);
    index.remove('a');
    index.remove('missing');
    expect(index.size).toBe(0);
    index.set('z', { minX: 0, minY: 0, maxX: 1, maxY: 1 });
    index.clear();
    expect(index.size).toBe(0);
  });
});

describe('collision', () => {
  const item = (
    id: string,
    x: number,
    z: number,
    w = 1000,
    d = 1000,
    yaw = 0,
    y0 = 0,
    y1 = 800,
  ): PlacedItem => ({
    id,
    obb: footprintOBB({ x, z }, { w, d }, yaw),
    y0,
    y1,
  });

  it('separates touching boxes and detects real overlap', () => {
    expect(obbOverlap(item('a', 0, 0).obb, item('b', 1000, 0).obb)).toBe(false);
    expect(obbOverlap(item('a', 0, 0).obb, item('b', 990, 0).obb)).toBe(true);
  });

  it('accounts for rotation', () => {
    const rotated = footprintOBB({ x: 0, z: 0 }, { w: 2000, d: 200 }, 45);
    const near = footprintOBB({ x: 500, z: 500 }, { w: 100, d: 100 }, 0);
    const far = footprintOBB({ x: 500, z: -500 }, { w: 100, d: 100 }, 0);
    // rotating +45 degrees about +y points local +x towards -z
    expect(obbOverlap(rotated, far)).toBe(true);
    expect(obbOverlap(rotated, near)).toBe(false);
    const b = obbBounds(rotated);
    expect(b.maxX).toBeCloseTo(Math.SQRT1_2 * 1000 + Math.SQRT1_2 * 100, 5);
  });

  it('flags collisions only where heights overlap and ignores hidden items', () => {
    const moving = item('m', 0, 0);
    expect(collisionFlags(moving, [item('o', 500, 0)], [], []).hits).toEqual(['o']);
    expect(
      collisionFlags(moving, [item('o', 500, 0, 1000, 1000, 0, 900, 1200)], [], []).collides,
    ).toBe(false);
    expect(collisionFlags(moving, [{ ...item('o', 500, 0), hidden: true }], [], []).collides).toBe(
      false,
    );
    expect(collisionFlags(moving, [moving], [], []).collides).toBe(false);
  });

  it('flags walls and door swings, but not swings above head height', () => {
    const moving = item('m', 0, 0);
    const wall = aabbToOBB({ minX: 400, minY: -2000, maxX: 600, maxY: 2000 });
    expect(collisionFlags(moving, [], [wall], []).collides).toBe(true);
    const swing = swingZone({ x: -2000, y: 0 }, { x: 1, y: 0 }, 1500, 900, 1);
    expect(collisionFlags(moving, [], [], [swing]).collides).toBe(true);
    expect(
      collisionFlags(item('h', 0, 0, 1000, 1000, 0, 2200, 2400), [], [], [swing]).collides,
    ).toBe(false);
  });

  it('builds swing zones on either side of the wall', () => {
    const left = swingZone({ x: 0, y: 0 }, { x: 1, y: 0 }, 100, 900, -1);
    const right = swingZone({ x: 0, y: 0 }, { x: 1, y: 0 }, 100, 900, 1);
    expect(left.cy).toBe(-450);
    expect(right.cy).toBe(450);
    expect(right.cx).toBe(550);
  });

  it('sizes a leaf zone by the leaf and puts it on its hinge jamb', () => {
    const start = swingZone({ x: 0, y: 0 }, { x: 1, y: 0 }, 100, 1600, 1, {
      width: 900,
      hinge: 'start',
    });
    const end = swingZone({ x: 0, y: 0 }, { x: 1, y: 0 }, 100, 1600, 1, {
      width: 700,
      hinge: 'end',
    });
    expect([start.cx, start.cy, start.hx, start.hy]).toEqual([550, 450, 450, 450]);
    // spans 1000 to 1700, the last 700 mm of an opening from 100 to 1700
    expect([end.cx, end.cy, end.hx, end.hy]).toEqual([1350, 350, 350, 350]);
    // without a leaf the zone is unchanged
    expect(swingZone({ x: 0, y: 0 }, { x: 1, y: 0 }, 100, 900, 1).cx).toBe(550);
  });

  it('flags clearance overlap from either side', () => {
    const wardrobe: PlacedItem = {
      ...item('w', 0, 0),
      obb: footprintOBB({ x: 0, z: 0 }, { w: 1000, d: 600 }, 0),
      clearance: footprintOBB({ x: 0, z: 0 }, { w: 1000, d: 600 }, 0, {
        front: 600,
        back: 0,
        left: 0,
        right: 0,
      }),
    };
    const inFront = item('c', 0, 800, 400, 400);
    const behind = item('c', 0, -800, 400, 400);
    expect(collisionFlags(wardrobe, [inFront], [], []).clearanceOverlap).toBe(true);
    expect(collisionFlags(wardrobe, [inFront], [], []).collides).toBe(false);
    expect(collisionFlags(wardrobe, [behind], [], []).clearanceOverlap).toBe(false);
    expect(collisionFlags(inFront, [wardrobe], [], []).clearanceOverlap).toBe(true);
  });
});

describe('snapPosition', () => {
  const subject = { x: 1234.4, y: 0, z: 777.6, halfX: 500, halfZ: 250 };
  const neighbour: SnapNeighbour = {
    box: { minX: 2000, minY: 0, maxX: 3000, maxY: 1000 },
    top: 800,
  };

  it('returns the input untouched (rounded) with every helper off', () => {
    const r = snapPosition(subject, ALL_HELPERS_OFF, [neighbour], [], false);
    expect(r.position).toEqual({ x: 1234, y: 0, z: 778 });
    expect(r.guides).toEqual([]);
  });

  it('skips all snapping while Alt is held', () => {
    expect(snapPosition(subject, DEFAULT_HELPERS, [neighbour], [], true).position).toEqual({
      x: 1234,
      y: 0,
      z: 778,
    });
  });

  it('rounds to the grid', () => {
    const only = { ...ALL_HELPERS_OFF, gridSnap: true, gridStep: 50 as const };
    expect(snapPosition(subject, only, [], [], false).position).toEqual({ x: 1250, y: 0, z: 800 });
  });

  it('snaps an edge to a neighbouring edge within 20 mm', () => {
    const only = { ...ALL_HELPERS_OFF, edgeSnap: true };
    const r = snapPosition({ ...subject, x: 1485, z: 500 }, only, [neighbour], [], false);
    expect(r.position.x).toBe(1500);
    expect(snapPosition({ ...subject, x: 1400 }, only, [neighbour], [], false).position.x).toBe(
      1400,
    );
  });

  it('ignores neighbours that do not overlap on the other axis', () => {
    const only = { ...ALL_HELPERS_OFF, edgeSnap: true };
    const r = snapPosition({ ...subject, x: 1485, z: 5000 }, only, [neighbour], [], false);
    expect(r.position.x).toBe(1485);
  });

  it('snaps flush to a wall face and rests on the floor', () => {
    const only = { ...ALL_HELPERS_OFF, surfaceSnap: true };
    const face = { axis: 'x' as const, at: 0, lo: -1000, hi: 5000 };
    const r = snapPosition({ ...subject, x: 515, y: 12 }, only, [], [face], false);
    expect(r.position.x).toBe(500);
    expect(r.position.y).toBe(0);
  });

  it('stacks on top of an object below within 20 mm', () => {
    const only = { ...ALL_HELPERS_OFF, surfaceSnap: true };
    const r = snapPosition({ ...subject, x: 2500, z: 500, y: 790 }, only, [neighbour], [], false);
    expect(r.position.y).toBe(800);
    expect(snapPosition({ ...subject, y: 500 }, only, [], [], false).position.y).toBe(500);
  });

  it('aligns centres within 5 mm and reports a guide', () => {
    const only = { ...ALL_HELPERS_OFF, alignGuides: true };
    const r = snapPosition(
      { ...subject, x: 2500, z: 1800 + 2 - 250 },
      only,
      [neighbour],
      [],
      false,
    );
    expect(r.position.x).toBe(2500);
    expect(r.guides.some((g) => g.axis === 'x')).toBe(true);
  });
});

describe('scaleFromTarget', () => {
  const bounds = { w: 2, d: 1, h: 0.5 };
  it('returns typed values unchanged', () => {
    expect(scaleFromTarget(bounds, { w: 2000, d: 900, h: 850 }, false)).toEqual({
      w: 2000,
      d: 900,
      h: 850,
    });
  });
  it('scales uniformly from one typed axis when keeping the ratio', () => {
    expect(scaleFromTarget(bounds, { w: 1000 }, true)).toEqual({ w: 1000, d: 500, h: 250 });
  });
  it('keeps natural size on untyped axes otherwise', () => {
    expect(scaleFromTarget(bounds, { h: 400 }, false)).toEqual({ w: 2000, d: 1000, h: 400 });
  });
  it('rejects a flat model on a typed axis', () => {
    expect(() => scaleFromTarget({ w: 1, d: 0, h: 1 }, { d: 500 }, true)).toThrow(RangeError);
    expect(() => scaleFromTarget({ w: 1, d: 0, h: 1 }, { d: 500 }, true)).toThrow(/depth/);
  });
});
