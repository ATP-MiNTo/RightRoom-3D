import type { Opening, OpeningKind, Project, Wall, WallNode } from '@rp/schema';
import { describe, expect, it } from 'vitest';
import {
  WALK_CLEARANCE,
  WalkWorld,
  walkBlockers,
  walkMove,
  walkStart,
  type MutableVec2,
} from './walk';

type Plan = Pick<Project, 'nodes' | 'walls' | 'openings'>;

/** A closed rectangle of walls, centre line from (x0, y0) to (x1, y1), 100 mm thick. */
function box(x0: number, y0: number, x1: number, y1: number, thickness = 100): Plan {
  const pts = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ] as const;
  const nodes: Record<string, WallNode> = {};
  const walls: Record<string, Wall> = {};
  pts.forEach(([x, y], i) => (nodes[`n${i}`] = { id: `n${i}`, levelId: 'L', pos: { x, y } }));
  for (let i = 0; i < 4; i++)
    walls[`w${i}`] = {
      id: `w${i}`,
      levelId: 'L',
      startNodeId: `n${i}`,
      endNodeId: `n${(i + 1) % 4}`,
      thickness,
      faces: { left: {}, right: {} },
    };
  return { nodes, walls, openings: {} };
}

const opening = (wallId: string, kind: OpeningKind, offset: number, width: number): Opening => ({
  id: `o-${wallId}-${offset}`,
  wallId,
  kind,
  offset,
  width,
  height: 2100,
  sill: 0,
  frame: { depth: 100, width: 50 },
});

const withOpening = (p: Plan, o: Opening): Plan => ({
  ...p,
  openings: { ...p.openings, [o.id]: o },
});

const walk = (world: WalkWorld, from: MutableVec2, dx: number, dy: number, steps = 1) => {
  const at = { x: from.x, y: from.y };
  for (let i = 0; i < steps; i++) walkMove(world, at, dx, dy, at);
  return at;
};

describe('walkBlockers', () => {
  it('makes one box per wall around the centre line, closed at the corners', () => {
    const boxes = walkBlockers(box(0, 0, 4000, 3000));
    expect(boxes).toHaveLength(4);
    expect(boxes[0]).toEqual({ minX: -50, minY: -50, maxX: 4050, maxY: 50 });
    expect(boxes[1]).toEqual({ minX: 3950, minY: -50, maxX: 4050, maxY: 3050 });
  });

  it('leaves a gap at a door but not at a window', () => {
    const door = walkBlockers(
      withOpening(box(0, 0, 4000, 3000), opening('w0', 'swingDoor', 1000, 900)),
    );
    const top = door.filter((b) => b.maxY === 50);
    expect(top).toEqual([
      { minX: -50, minY: -50, maxX: 1000, maxY: 50 },
      { minX: 1900, minY: -50, maxX: 4050, maxY: 50 },
    ]);
    const window = walkBlockers(
      withOpening(box(0, 0, 4000, 3000), opening('w0', 'fixedWindow', 1000, 900)),
    );
    expect(window).toHaveLength(4);
  });

  it('handles doors at a wall end, overlapping doors and doors past the end', () => {
    let p = box(0, 0, 4000, 3000);
    p = withOpening(p, opening('w0', 'slidingDoor', 0, 800));
    p = withOpening(p, opening('w0', 'doubleDoor', 600, 600));
    p = withOpening(p, opening('w0', 'swingDoor', 3500, 900));
    const top = walkBlockers(p).filter((b) => b.maxY === 50 && b.minY === -50);
    expect(top).toEqual([{ minX: 1200, minY: -50, maxX: 3500, maxY: 50 }]);
  });

  it('skips walls with a missing node or no length', () => {
    const p = box(0, 0, 4000, 3000);
    p.walls.bad = { ...p.walls.w0!, id: 'bad', endNodeId: 'missing' };
    p.walls.zero = { ...p.walls.w0!, id: 'zero', endNodeId: 'n0' };
    expect(walkBlockers(p)).toHaveLength(4);
  });
});

describe('walkMove', () => {
  const world = new WalkWorld(walkBlockers(box(0, 0, 4000, 3000)));

  it('moves freely in the open', () => {
    const at = walk(world, { x: 2000, y: 1500 }, 300, -200);
    expect(at.x).toBeCloseTo(2300, 6);
    expect(at.y).toBeCloseTo(1300, 6);
  });

  it('stops the eye the clearance away from a wall face', () => {
    const at = walk(world, { x: 2000, y: 1500 }, 200, 0, 40);
    expect(at.x).toBeCloseTo(3950 - WALK_CLEARANCE, 6);
    expect(at.y).toBeCloseTo(1500, 6);
  });

  it('slides along a wall when walking into it at an angle', () => {
    const at = walk(world, { x: 2000, y: 1500 }, 100, 100, 30);
    expect(at.x).toBeCloseTo(3700, 6);
    expect(at.y).toBeCloseTo(2700, 6);
  });

  it('cannot pass through a wall in one long step', () => {
    const at = walk(world, { x: 2000, y: 1500 }, 5000, 0);
    expect(at.x).toBeLessThanOrEqual(3700 + 1e-6);
  });

  it('pushes a point that starts inside a wall out by the nearest side', () => {
    const fromLeft = walk(world, { x: 3960, y: 1500 }, 0, 0);
    expect(fromLeft.x).toBeCloseTo(3700, 6);
    const fromRight = walk(world, { x: 4040, y: 1500 }, 0, 0);
    expect(fromRight.x).toBeCloseTo(4300, 6);
    const fromTop = walk(world, { x: 2000, y: -40 }, 0, 0);
    expect(fromTop.y).toBeCloseTo(-300, 6);
    const fromBottom = walk(world, { x: 2000, y: 40 }, 0, 0);
    expect(fromBottom.y).toBeCloseTo(300, 6);
  });

  it('writes into the point it was given', () => {
    const at = { x: 1000, y: 1000 };
    expect(walkMove(world, at, 10, 0, at)).toBe(at);
    expect(at).toEqual({ x: 1010, y: 1000 });
  });

  it('passes through a door opening and is held at its jambs', () => {
    const door = new WalkWorld(
      walkBlockers(withOpening(box(0, 0, 4000, 3000), opening('w0', 'swingDoor', 1500, 1000))),
    );
    // straight through the middle of the door, out of the room
    const out = walk(door, { x: 2000, y: 1500 }, 0, -100, 25);
    expect(out.y).toBeCloseTo(-1000, 6);
    expect(out.x).toBeCloseTo(2000, 6);
    // walking up beside the door's edge slides the eye into the opening
    const edge = walk(door, { x: 1600, y: 1500 }, 0, -100, 25);
    expect(edge.y).toBeLessThan(-500);
    expect(edge.x).toBeGreaterThanOrEqual(1500 + WALK_CLEARANCE - 1e-6);
    // the same walk without the door stops inside the room
    const shut = walk(world, { x: 2000, y: 1500 }, 0, -100, 25);
    expect(shut.y).toBeCloseTo(50 + WALK_CLEARANCE, 6);
  });

  it('reads only the boxes listed in the cell of the point', () => {
    expect(world.near(2000, 1500)).toEqual([]);
    expect(world.near(3900, 1500)).toContain(1);
    expect(new WalkWorld([], 100).near(0, 0)).toEqual([]);
  });
});

describe('walkStart', () => {
  const rect = (x0: number, y0: number, x1: number, y1: number) => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];

  it('starts in the middle of the largest room, looking along its longer side', () => {
    const start = walkStart(
      [
        { inner: rect(0, 0, 2000, 2000), area: 4e6 },
        { inner: rect(3000, 0, 5000, 6000), area: -12e6 },
      ],
      { x: 0, y: 0 },
    );
    expect(start).toEqual({ pos: { x: 4000, y: 3000 }, dir: { x: 0, y: 1 } });
    const wide = walkStart([{ inner: rect(0, 0, 6000, 2000), area: 12e6 }], { x: 0, y: 0 });
    expect(wide.dir).toEqual({ x: 1, y: 0 });
  });

  it('stays inside an L-shaped room', () => {
    const ell = [
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6000, y: 1000 },
      { x: 1000, y: 1000 },
      { x: 1000, y: 6000 },
      { x: 0, y: 6000 },
    ];
    const { pos } = walkStart([{ inner: ell, area: 11e6 }], { x: 0, y: 0 });
    expect(pos.x < 1000 || pos.y < 1000).toBe(true);
  });

  it('falls back to the given point with no room', () => {
    expect(walkStart([{ inner: [], area: 0 }], { x: 5, y: 7 })).toEqual({
      pos: { x: 5, y: 7 },
      dir: { x: 1, y: 0 },
    });
  });
});
