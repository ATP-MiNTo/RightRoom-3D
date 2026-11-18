import { describe, expect, it } from 'vitest';
import type { Vec2 } from '@rp/schema';
import { innerLength } from './measure';
import { detectRooms } from './rooms';
import {
  centreForInner,
  cornerKind,
  fitTypedLoop,
  guessWinding,
  innerForCentre,
  type TypedFit,
} from './typedFit';
import type { GraphIn } from './types';

type Dir = 'r' | 'd' | 'l' | 'u';
const VEC: Record<Dir, Vec2> = {
  r: { x: 1, y: 0 },
  d: { x: 0, y: 1 },
  l: { x: -1, y: 0 },
  u: { x: 0, y: -1 },
};

interface Step {
  dir: Dir;
  /** The typed room-side length, or null for a wall that was only clicked (drawn at `centre`). */
  inner: number | null;
  centre?: number;
}

/**
 * The nodes of a chain drawn the way the wall tool draws it before the room closes: a typed wall
 * is its typed length plus its own thickness. The last node is the end of the last step; the
 * closing wall runs from there back to the start.
 */
function drawn(start: Vec2, steps: Step[], thickness: number[]): Vec2[] {
  const points = [start];
  steps.forEach((s, i) => {
    const c = s.inner === null ? s.centre! : s.inner + thickness[i]!;
    const p = points[i]!;
    points.push({ x: p.x + VEC[s.dir].x * c, y: p.y + VEC[s.dir].y * c });
  });
  return points;
}

const mirrorY = (points: Vec2[]): Vec2[] =>
  points.map((p) => ({ x: p.x, y: p.y === 0 ? 0 : -p.y }));

/** The real room-side length of every wall of the loop, measured with the room detection. */
function innerLengths(points: Vec2[], thickness: number[]): (number | null)[] {
  const nodes: GraphIn['nodes'] = {};
  const walls: GraphIn['walls'] = {};
  points.forEach((p, i) => (nodes[`n${i}`] = p));
  points.forEach((_, i) => {
    walls[`w${i}`] = {
      id: `w${i}`,
      a: `n${i}`,
      b: `n${(i + 1) % points.length}`,
      thickness: thickness[i]!,
    };
  });
  const g = { nodes, walls };
  const rooms = detectRooms(g);
  expect(rooms).toHaveLength(1);
  return points.map((_, i) => innerLength(g, rooms[0]!, `w${i}`));
}

const points = (fit: TypedFit): Vec2[] => {
  if ('error' in fit) throw new Error(fit.error);
  return fit.points;
};

const same = (n: number, t: number): number[] => Array<number>(n).fill(t);

/** The user's notch, clockwise: right 450, down 350, left 60, down 103, right 60, down 235, left 450. */
const NOTCH: Step[] = [
  { dir: 'r', inner: 450 },
  { dir: 'd', inner: 350 },
  { dir: 'l', inner: 60 },
  { dir: 'd', inner: 103 },
  { dir: 'r', inner: 60 },
  { dir: 'd', inner: 235 },
  { dir: 'l', inner: 450 },
];
const NOTCH_INNER = [450, 350, 60, 103, 60, 235, 450, 688];

describe('corner helpers', () => {
  it('tells convex from reflex by the winding', () => {
    // Clockwise on screen (y down): right then down is a right turn, convex.
    expect(cornerKind(VEC.r, VEC.d, 1)).toBe(-1);
    expect(cornerKind(VEC.d, VEC.r, 1)).toBe(1);
    expect(cornerKind(VEC.r, VEC.u, -1)).toBe(-1);
    expect(cornerKind(VEC.u, VEC.r, -1)).toBe(1);
    expect(cornerKind(VEC.r, VEC.r, 1)).toBe(0);
  });

  it('converts between centre and inner lengths', () => {
    expect(centreForInner(450, -1, 10, -1, 10)).toBe(460);
    expect(centreForInner(60, -1, 10, 1, 10)).toBe(60);
    expect(centreForInner(103, 1, 10, 1, 10)).toBe(93);
    expect(innerForCentre(460, -1, 10, -1, 10)).toBe(450);
    expect(innerForCentre(93, 1, 10, 1, 10)).toBe(103);
  });

  it('guesses the winding from the turns so far', () => {
    const cw: Vec2[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect(guessWinding(cw.slice(0, 2))).toBe(0);
    expect(guessWinding(cw)).toBe(1);
    expect(guessWinding(mirrorY(cw))).toBe(-1);
    // Right, down, then a left turn: the net turning is still clockwise (the first turn breaks the tie).
    expect(guessWinding([...cw, { x: 5, y: 10 }, { x: 5, y: 20 }])).toBe(1);
  });
});

/** The chain end moved onto the closing wall's line through the start, as the wall tool does when it closes. */
function aligned(points: Vec2[], closing: 'vertical' | 'horizontal'): Vec2[] {
  const last = points[points.length - 1]!;
  const home = points[0]!;
  return [
    ...points.slice(0, -1),
    closing === 'vertical' ? { x: home.x, y: last.y } : { x: last.x, y: home.y },
  ];
}

describe('fitTypedLoop on chains typed in order, every wall but the closing one', () => {
  const t = (n: number) => same(n, 10);
  const orientations = [
    ['clockwise', (p: Vec2[]) => p],
    ['counter-clockwise', mirrorY],
  ] as const;
  const L: Step[] = [
    { dir: 'r', inner: 390 },
    { dir: 'd', inner: 190 },
    { dir: 'l', inner: 200 },
    { dir: 'd', inner: 200 },
    { dir: 'l', inner: 190 },
  ];

  it.each(orientations)('fits an L with its true lengths (%s)', (_n, orient) => {
    const before = orient(aligned(drawn({ x: 0, y: 0 }, L, t(6)), 'vertical'));
    const out = points(fitTypedLoop(before, [...L.map((s) => s.inner), null], t(6)));
    expect(innerLengths(out, t(6))).toEqual([390, 190, 200, 200, 190, 390]);
    expect(out[0]).toEqual(before[0]);
  });

  it.each(orientations)('fits a U with its true lengths (%s)', (_n, orient) => {
    const steps: Step[] = [
      { dir: 'u', inner: 400 },
      { dir: 'r', inner: 100 },
      { dir: 'd', inner: 200 },
      { dir: 'r', inner: 100 },
      { dir: 'u', inner: 200 },
      { dir: 'r', inner: 100 },
      { dir: 'd', inner: 400 },
    ];
    const before = orient(aligned(drawn({ x: 0, y: 500 }, steps, t(8)), 'horizontal'));
    const out = points(fitTypedLoop(before, [...steps.map((s) => s.inner), null], t(8)));
    expect(innerLengths(out, t(8))).toEqual([400, 100, 200, 100, 200, 100, 400, 300]);
  });

  it.each(orientations)('fits the notch (%s)', (_n, orient) => {
    const before = orient(aligned(drawn({ x: 0, y: 0 }, NOTCH, t(8)), 'vertical'));
    const out = points(fitTypedLoop(before, [...NOTCH.map((s) => s.inner), null], t(8)));
    expect(innerLengths(out, t(8))).toEqual(NOTCH_INNER);
  });

  it.each(orientations)('leaves a rectangle alone (%s)', (_n, orient) => {
    const steps: Step[] = [
      { dir: 'r', inner: 450 },
      { dir: 'd', inner: 350 },
      { dir: 'l', inner: 450 },
    ];
    const before = orient(aligned(drawn({ x: 0, y: 0 }, steps, t(4)), 'vertical'));
    expect(points(fitTypedLoop(before, [450, 350, 450, null], t(4)))).toEqual(before);
  });

  it('lets an untyped wall on the other axis take a gap the closing wall cannot', () => {
    // The L with its step clicked in rather than typed: the step takes the 10 mm difference.
    const steps = L.map((s, i) => (i === 2 ? { dir: s.dir, inner: null, centre: 190 } : s));
    const before = aligned(drawn({ x: 0, y: 0 }, steps, t(6)), 'vertical');
    const out = points(fitTypedLoop(before, [390, 190, null, 200, 190, null], t(6)));
    expect(innerLengths(out, t(6))).toEqual([390, 190, 200, 200, 190, 390]);
  });
});

describe('fitTypedLoop', () => {
  it.each([
    ['clockwise', (p: Vec2[]) => p],
    ['counter-clockwise', mirrorY],
  ])('leaves a typed rectangle alone (%s)', (_name, orient) => {
    const t = same(4, 10);
    const steps: Step[] = [
      { dir: 'r', inner: 450 },
      { dir: 'd', inner: 350 },
      { dir: 'l', inner: 450 },
    ];
    const start = orient(drawn({ x: 1000, y: 1000 }, steps, t));
    const typed = [450, 350, 450, null];
    const out = points(fitTypedLoop(start, typed, t));
    expect(out).toEqual(start);
    expect(innerLengths(out, t)).toEqual([450, 350, 450, 350]);
  });

  it.each([
    ['clockwise', (p: Vec2[]) => p],
    ['counter-clockwise', mirrorY],
  ])('keeps every typed length exact at the notch (%s)', (_name, orient) => {
    const t = same(8, 10);
    const before = orient(drawn({ x: 1000, y: 1000 }, NOTCH, t));
    // As drawn, the notch is off: the walls at the reflex corners are too long.
    expect(innerLengths(before, t)).not.toEqual(NOTCH_INNER);
    const typed = [...NOTCH.map((s) => s.inner), null];
    const out = points(fitTypedLoop(before, typed, t));
    expect(innerLengths(out, t)).toEqual(NOTCH_INNER);
    // The start stays put, and the lower right wall lines up with the upper one.
    expect(out[0]).toEqual(before[0]);
    expect(out[5]!.x).toBe(out[1]!.x);
    expect(out[6]!.x).toBe(out[1]!.x);
  });

  it('absorbs a slightly different notch in the closing wall', () => {
    // 60 / 103 / 67 would leave the bottom 7 cm out of line, so the bottom is typed 457 to close.
    const t = same(8, 10);
    const steps = NOTCH.map((s, i) =>
      i === 4 ? { ...s, inner: 67 } : i === 6 ? { ...s, inner: 457 } : s,
    );
    const before = drawn({ x: 0, y: 0 }, steps, t);
    const typed = [...steps.map((s) => s.inner), null];
    const out = points(fitTypedLoop(before, typed, t));
    expect(innerLengths(out, t)).toEqual([450, 350, 60, 103, 67, 235, 457, 688]);
  });

  it('keeps an untyped wall at its drawn centre length', () => {
    const t = same(8, 10);
    // The same notch with the 103 wall clicked in rather than typed: it keeps its drawn centre
    // length (113). Between two reflex corners that measures 113 + 10 = 123 room-side.
    const steps = NOTCH.map((s, i) => (i === 3 ? { dir: s.dir, inner: null, centre: 113 } : s));
    const before = drawn({ x: 0, y: 0 }, steps, t);
    const typed = [...steps.map((s) => s.inner), null];
    const out = points(fitTypedLoop(before, typed, t));
    const lengths = innerLengths(out, t);
    expect(lengths.filter((_, i) => i !== 3 && i !== 7)).toEqual([450, 350, 60, 60, 235, 450]);
    expect(lengths[3]).toBe(123);
  });

  it('fits a U shape whose closing wall is horizontal', () => {
    // Up the left side, a notch of 100 x 200 cut into the top, then down the right side.
    const t = same(8, 10);
    const steps: Step[] = [
      { dir: 'u', inner: 400 },
      { dir: 'r', inner: 100 },
      { dir: 'd', inner: 200 },
      { dir: 'r', inner: 100 },
      { dir: 'u', inner: 200 },
      { dir: 'r', inner: 100 },
      { dir: 'd', inner: 400 },
    ];
    const start = { x: 0, y: 500 };
    for (const orient of [(p: Vec2[]) => p, mirrorY]) {
      const before = orient(drawn(start, steps, t));
      const typed = [...steps.map((s) => s.inner), null];
      const out = points(fitTypedLoop(before, typed, t));
      expect(innerLengths(out, t)).toEqual([400, 100, 200, 100, 200, 100, 400, 300]);
    }
  });

  it('fits an L shape where an untyped wall is clicked in', () => {
    const t = same(6, 10);
    // Any closed L as drawn; the step is typed 200, the lower arm 190, the clicked wall is left as drawn.
    const before: Vec2[] = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 200 },
      { x: 200, y: 200 },
      { x: 200, y: 400 },
      { x: 0, y: 400 },
    ];
    const typed = [390, 190, 200, null, 190, null];
    const out = points(fitTypedLoop(before, typed, t));
    expect(out).toEqual(before);
    expect(innerLengths(out, t)).toEqual([390, 190, 200, 200, 190, 390]);
  });

  it('refuses an L whose typed lengths contradict each other', () => {
    const t = same(6, 10);
    // 390 across the top, and 190 for both the step and the bottom: the real step is 200.
    const before: Vec2[] = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 200 },
      { x: 210, y: 200 },
      { x: 210, y: 400 },
      { x: 0, y: 400 },
    ];
    expect(fitTypedLoop(before, [390, 190, 190, 190, 190, null], t)).toEqual({
      error: 'The typed lengths cannot all be kept',
    });
  });

  it('refits a typed closing wall only when its length is the typed one', () => {
    const t = same(4, 10);
    const rect: Vec2[] = [
      { x: 0, y: 0 },
      { x: 410, y: 0 },
      { x: 410, y: 310 },
      { x: 0, y: 310 },
    ];
    expect(points(fitTypedLoop(rect, [400, 300, 400, 300], t))).toEqual(rect);
    expect(fitTypedLoop(rect, [400, 300, 400, 310], t)).toEqual({
      error: 'The typed lengths cannot all be kept',
    });
  });

  it('uses the thickness of the walls on either side of a corner', () => {
    // Thick side walls (20) and thin top and bottom walls (10): the top is 450 between the side faces.
    const t = [10, 20, 10, 20];
    const steps: Step[] = [
      { dir: 'r', inner: 450 },
      { dir: 'd', inner: 350 },
      { dir: 'l', inner: 450 },
    ];
    const before = drawn({ x: 0, y: 0 }, steps, t);
    const typed = [450, 350, 450, null];
    const out = points(fitTypedLoop(before, typed, t));
    expect(innerLengths(out, t)).toEqual([450, 350, 450, 350]);
    // The centre-line width is the inner width plus half of each side wall.
    expect(out[1]!.x - out[0]!.x).toBe(470);
    expect(out[2]!.y - out[1]!.y).toBe(360);
  });

  it('keeps a straight run of two walls exact', () => {
    // Two walls along the top, typed 200 and 250. Their joint is not a corner, so each is only
    // half a thickness longer than typed at the convex end: 205 + 255 + 310 / 460 round the room.
    const t = same(5, 10);
    const before: Vec2[] = [
      { x: 0, y: 0 },
      { x: 210, y: 0 },
      { x: 470, y: 0 },
      { x: 470, y: 310 },
      { x: 0, y: 310 },
    ];
    const typed = [200, 250, 300, 450, null];
    const out = points(fitTypedLoop(before, typed, t));
    expect(out.slice(0, 4)).toEqual([
      { x: 0, y: 0 },
      { x: 205, y: 0 },
      { x: 460, y: 0 },
      { x: 460, y: 310 },
    ]);
    expect(innerLengths(out, t).slice(0, 4)).toEqual([200, 250, 300, 450]);
  });

  it('refuses a fit that leaves a wall too short', () => {
    const t = same(8, 10);
    // A notch only 3 mm of centre line deep between two reflex corners.
    const steps = NOTCH.map((s, i) => (i === 3 ? { ...s, inner: 13 } : s));
    const before = drawn({ x: 0, y: 0 }, steps, t);
    const typed = [...steps.map((s) => s.inner), null];
    expect(fitTypedLoop(before, typed, t)).toEqual({
      error: 'The typed lengths would leave a wall too short',
    });
  });

  it('rejects loops it cannot read', () => {
    const t = same(3, 10);
    const tri: Vec2[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
    ];
    expect(fitTypedLoop(tri, [null, null, null], t)).toHaveProperty('error');
    expect(fitTypedLoop(tri.slice(0, 2), [null, null], same(2, 10))).toHaveProperty('error');
    const flat: Vec2[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 50, y: 0 },
    ];
    expect(fitTypedLoop(flat, [null, null, null], t)).toHaveProperty('error');
    const line: Vec2[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 300, y: 0 },
    ];
    expect(fitTypedLoop(line, [null, null, null, null], same(4, 10))).toHaveProperty('error');
  });
});
