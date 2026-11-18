import { describe, expect, it } from 'vitest';
import { boundsOf, topologyOf, wallFootprint, wallShape } from './footprints';
import { addWallChain, orphanNodes, splitWallAt, wallsAtNode } from './graphOps';
import { traceFaces } from './halfEdge';
import { detectRooms, faceRoomsByWall, matchRooms, roomSidesByWall } from './rooms';
import { growSideOf } from './growSide';
import { polyArea, type GraphIn } from './types';
import { chain } from './testUtils';
import {
  checkMove,
  collinearWallIds,
  lineBlocker,
  moveNodeOrtho,
  moveWallPerpendicular,
  oneSidedThickness,
  setCentreLength,
  setInnerLength,
} from './orthoNode';
import { innerLength } from './measure';

const square = () =>
  chain([
    [0, 0],
    [4100, 0],
    [4100, 3600],
    [0, 3600],
  ]);

/** Two rooms side by side sharing the wall M-D. */
function twoRooms(): GraphIn {
  const nodes = {
    A: { x: 0, y: 0 },
    M: { x: 2000, y: 0 },
    B: { x: 4000, y: 0 },
    C: { x: 4000, y: 3000 },
    D: { x: 2000, y: 3000 },
    E: { x: 0, y: 3000 },
  };
  const mk = (id: string, a: string, b: string) => ({ id, a, b, thickness: 100 });
  return {
    nodes,
    walls: {
      AM: mk('AM', 'A', 'M'),
      MB: mk('MB', 'M', 'B'),
      BC: mk('BC', 'B', 'C'),
      CD: mk('CD', 'C', 'D'),
      DE: mk('DE', 'D', 'E'),
      EA: mk('EA', 'E', 'A'),
      MD: mk('MD', 'M', 'D'),
    },
  };
}

describe('traceFaces and detectRooms', () => {
  it('finds one room in a square and discards the outer face', () => {
    const faces = traceFaces(square());
    expect(faces).toHaveLength(2);
    expect(faces.filter((f) => f.area > 0)).toHaveLength(1);
    expect(detectRooms(square())).toHaveLength(1);
    expect(detectRooms(square())[0]!.area).toBe(4100 * 3600);
  });

  it('splits a room when a dividing wall is added', () => {
    const rooms = detectRooms(twoRooms());
    expect(rooms).toHaveLength(2);
    expect(rooms.map((r) => r.area).sort()).toEqual([6_000_000, 6_000_000]);
    const shared = rooms.filter((r) => r.wallIds.includes('MD'));
    expect(shared).toHaveLength(2);
  });

  it('ignores dangling walls', () => {
    const g = square();
    g.nodes.far = { x: 6000, y: 0 };
    g.nodes.mid = { x: 4100, y: 0 };
    g.walls.spur = { id: 'spur', a: 'n1', b: 'far', thickness: 100 };
    const rooms = detectRooms(g);
    expect(rooms).toHaveLength(1);
    expect(rooms[0]!.wallIds).not.toContain('spur');
  });

  it('returns nothing for an open chain', () => {
    expect(
      detectRooms(
        chain(
          [
            [0, 0],
            [1000, 0],
            [1000, 1000],
          ],
          100,
          false,
        ),
      ),
    ).toEqual([]);
  });
});

describe('matchRooms', () => {
  it('keeps the id of the largest overlap when a room splits', () => {
    const detected = detectRooms(twoRooms());
    const existing = [{ id: 'old', wallIds: ['AM', 'MB', 'BC', 'CD', 'DE', 'EA'] }];
    const m = matchRooms(detected, existing);
    expect(m.matched.size).toBe(1);
    expect(m.created).toHaveLength(1);
    expect(m.removed).toEqual([]);
  });

  it('reports rooms that disappeared', () => {
    const m = matchRooms([], [{ id: 'gone', wallIds: ['x'] }]);
    expect(m.removed).toEqual(['gone']);
  });

  it('breaks ties by lowest id', () => {
    const d = detectRooms(square());
    const m = matchRooms(d, [
      { id: 'b', wallIds: ['w0', 'w1'] },
      { id: 'a', wallIds: ['w2', 'w3'] },
    ]);
    expect(m.matched.get(0)).toBe('a');
    expect(m.removed).toEqual(['b']);
  });
});

describe('moveNodeOrtho', () => {
  it('widens a rectangle by moving one corner', () => {
    const g = square();
    const r = moveNodeOrtho(g, 'n1', { x: 200, y: 0 });
    if ('error' in r) throw new Error(r.error);
    expect(r.moved.n1).toEqual({ x: 4300, y: 0 });
    expect(r.moved.n2).toEqual({ x: 4300, y: 3600 });
    expect(Object.keys(r.moved)).toHaveLength(2);
  });

  it('moves both axes at once', () => {
    const r = moveNodeOrtho(square(), 'n2', { x: 100, y: 100 });
    if ('error' in r) throw new Error(r.error);
    expect(r.moved.n2).toEqual({ x: 4200, y: 3700 });
    expect(r.moved.n3).toEqual({ x: 0, y: 3700 });
    expect(r.moved.n1).toEqual({ x: 4200, y: 0 });
  });

  it('rejects a move that collapses a wall', () => {
    const r = moveNodeOrtho(square(), 'n1', { x: -4095, y: 0 });
    expect(r).toHaveProperty('error');
    const flipped = moveNodeOrtho(square(), 'n1', { x: -5000, y: 0 });
    expect(flipped).toHaveProperty('error');
  });

  it('rejects a move that makes walls cross', () => {
    const g = twoRooms();
    // a free-standing wall in the way of the shared wall's path
    g.nodes.P = { x: 2500, y: 1500 };
    g.nodes.Q = { x: 3000, y: 1500 };
    g.walls.PQ = { id: 'PQ', a: 'P', b: 'Q', thickness: 100 };
    const r = moveWallPerpendicular(g, 'MD', 800);
    expect(r).toHaveProperty('error');
  });

  it('errors on unknown ids', () => {
    expect(moveNodeOrtho(square(), 'nope', { x: 1, y: 1 })).toHaveProperty('error');
    expect(moveWallPerpendicular(square(), 'nope', 1)).toHaveProperty('error');
  });
});

describe('checkMove', () => {
  it('accepts moves that keep every wall straight, long enough and uncrossed', () => {
    const g = square();
    const moves = { n1: { x: 4200, y: 0 }, n2: { x: 4200, y: 3600 } };
    expect(checkMove(g, moves)).toEqual({ moved: moves });
    expect(checkMove(g, {})).toEqual({ moved: {} });
  });

  it('refuses a move that leaves a wall diagonal', () => {
    expect(checkMove(square(), { n1: { x: 4100, y: 100 } })).toEqual({
      error: 'wall w0 would stop being straight',
    });
  });

  it('refuses a move that shortens a wall too far or crosses another', () => {
    expect(checkMove(square(), { n1: { x: 5, y: 0 } })).toHaveProperty('error');
    const g = twoRooms();
    expect(checkMove(g, { M: { x: 2000, y: 0 }, D: { x: 4500, y: 3000 } })).toHaveProperty('error');
  });
});

describe('setCentreLength', () => {
  it('slides the far node so the centre line is exact, whatever the corners', () => {
    const g = square();
    const r = setCentreLength(g, 'w0', 4300);
    expect(r).toEqual({
      moved: { n1: { x: 4300, y: 0 }, n2: { x: 4300, y: 3600 } },
    });
    expect(setCentreLength(g, 'w0', 3000)).toEqual({
      moved: { n1: { x: 3000, y: 0 }, n2: { x: 3000, y: 3600 } },
    });
    // The room-side length follows by one thickness; the centre line is what was asked.
    const [room] = detectRooms(g);
    expect(innerLength(g, room!, 'w0')).toBe(4000);
  });

  it('moves the far end of a wall drawn against its direction', () => {
    const g = square();
    // w2 runs from n2 (4100, 3600) to n3 (0, 3600), leftwards.
    expect(setCentreLength(g, 'w2', 4000)).toEqual({
      moved: { n3: { x: 100, y: 3600 }, n0: { x: 100, y: 0 } },
    });
  });

  it('does nothing for the same length, and errors for an unknown wall or a wall made too short', () => {
    const g = square();
    expect(setCentreLength(g, 'w0', 4100)).toEqual({ moved: {} });
    expect(setCentreLength(g, 'nope', 10)).toHaveProperty('error');
    expect(setCentreLength(g, 'w0', 5)).toHaveProperty('error');
  });
});

describe('shared wall', () => {
  it('resizes both rooms when the shared wall moves 200 mm', () => {
    const g = twoRooms();
    const before = detectRooms(g);
    const r = moveWallPerpendicular(g, 'MD', 200);
    if ('error' in r) throw new Error(r.error);
    const after: GraphIn = { nodes: { ...g.nodes, ...r.moved }, walls: g.walls };
    const rooms = detectRooms(after);
    const left = rooms.find((x) => x.wallIds.includes('EA'))!;
    const right = rooms.find((x) => x.wallIds.includes('BC'))!;
    const leftBefore = before.find((x) => x.wallIds.includes('EA'))!;
    const rightBefore = before.find((x) => x.wallIds.includes('BC'))!;
    expect(innerLength(after, left, 'AM')! - innerLength(g, leftBefore, 'AM')!).toBe(200);
    expect(innerLength(after, right, 'MB')! - innerLength(g, rightBefore, 'MB')!).toBe(-200);
    expect(Object.keys(after.walls)).toContain('MD');
  });
});

describe('setInnerLength', () => {
  it('makes a wall exactly the typed inner length', () => {
    const g = square();
    const room = detectRooms(g)[0]!;
    const r = setInnerLength(g, room, 'w0', 4200);
    if ('error' in r) throw new Error(r.error);
    const after: GraphIn = { nodes: { ...g.nodes, ...r.moved }, walls: g.walls };
    expect(innerLength(after, detectRooms(after)[0]!, 'w0')).toBe(4200);
    expect(innerLength(after, detectRooms(after)[0]!, 'w2')).toBe(4200);
  });

  it('is a no-op for the current length and errors for foreign walls', () => {
    const g = square();
    const room = detectRooms(g)[0]!;
    expect(setInnerLength(g, room, 'w0', 4000)).toEqual({ moved: {} });
    expect(setInnerLength(g, room, 'zzz', 4000)).toHaveProperty('error');
    const g2 = twoRooms();
    const rooms = detectRooms(g2);
    const left = rooms.find((x) => x.wallIds.includes('EA'))!;
    expect(setInnerLength(g2, left, 'BC', 100)).toHaveProperty('error');
  });

  it('rejects a length that would collapse the wall', () => {
    const g = square();
    const room = detectRooms(g)[0]!;
    expect(setInnerLength(g, room, 'w0', -5000)).toHaveProperty('error');
  });
});

describe('footprints', () => {
  const area = (g: GraphIn) => {
    const topo = topologyOf(g);
    return Object.keys(g.walls).reduce(
      (s, id) => s + Math.abs(polyArea(wallFootprint(g, topo, id))),
      0,
    );
  };

  it('tiles an L corner without gap or overlap', () => {
    const g = chain(
      [
        [0, 0],
        [1000, 0],
        [1000, 1000],
      ],
      100,
      false,
    );
    // the horizontal wall owns the corner square, the vertical one starts below it
    expect(area(g)).toBe(1050 * 100 + 950 * 100);
    const b = boundsOf(Object.keys(g.walls).flatMap((id) => wallFootprint(g, topologyOf(g), id)));
    expect(b).toEqual({ minX: 0, minY: -50, maxX: 1050, maxY: 1000 });
  });

  describe('L corner owner', () => {
    /** A horizontal wall from the origin and a vertical wall down from its end, under the given ids. */
    const ell = (horizontalId: string, verticalId: string): GraphIn => ({
      nodes: { p: { x: 0, y: 0 }, q: { x: 1000, y: 0 }, r: { x: 1000, y: 1000 } },
      walls: {
        [horizontalId]: { id: horizontalId, a: 'p', b: 'q', thickness: 100 },
        [verticalId]: { id: verticalId, a: 'q', b: 'r', thickness: 200 },
      },
    });
    const summary = (g: GraphIn, horizontalId: string, verticalId: string) => {
      const topo = topologyOf(g);
      const h = wallShape(g, topo, horizontalId);
      const v = wallShape(g, topo, verticalId);
      return {
        h: [h.extStart, h.extEnd],
        v: [v.extStart, v.extEnd],
        area: area(g),
        bounds: boundsOf(Object.keys(g.walls).flatMap((id) => wallFootprint(g, topo, id))),
      };
    };
    const area = (g: GraphIn) => {
      const topo = topologyOf(g);
      return Object.keys(g.walls).reduce(
        (s, id) => s + Math.abs(polyArea(wallFootprint(g, topo, id))),
        0,
      );
    };

    it('does not depend on which wall has the lower id', () => {
      const lowHorizontal = summary(ell('a', 'b'), 'a', 'b');
      const highHorizontal = summary(ell('b', 'a'), 'b', 'a');
      expect(highHorizontal).toEqual(lowHorizontal);
    });

    it('extends the horizontal wall and shortens the vertical one, even with the higher id', () => {
      const g = ell('zzz', 'aaa');
      const topo = topologyOf(g);
      expect(wallShape(g, topo, 'zzz').extEnd).toBe(100);
      expect(wallShape(g, topo, 'aaa').extStart).toBe(-50);
      expect(area(g)).toBe(1100 * 100 + 950 * 200);
    });

    it('extends the horizontal wall when it is drawn from the corner outwards', () => {
      const g: GraphIn = {
        nodes: { p: { x: 0, y: 0 }, q: { x: 1000, y: 0 }, r: { x: 0, y: 1000 } },
        walls: {
          a: { id: 'a', a: 'p', b: 'r', thickness: 100 },
          z: { id: 'z', a: 'p', b: 'q', thickness: 100 },
        },
      };
      const topo = topologyOf(g);
      expect(wallShape(g, topo, 'z').extStart).toBe(50);
      expect(wallShape(g, topo, 'a').extStart).toBe(-50);
    });
  });

  it('leaves a free end square', () => {
    const g = chain(
      [
        [0, 0],
        [1000, 0],
      ],
      100,
      false,
    );
    const s = wallShape(g, topologyOf(g), 'w0');
    expect(s.extStart).toBe(0);
    expect(s.extEnd).toBe(0);
  });

  it('stops a T stem at the face of the through wall', () => {
    const g = twoRooms();
    const topo = topologyOf(g);
    const stem = wallShape(g, topo, 'MD');
    expect(stem.extStart).toBe(-50);
    expect(stem.extEnd).toBe(-50);
    const am = wallShape(g, topo, 'AM');
    expect(am.extEnd).toBe(0);
    expect(am.extStart).toBe(50);
  });

  it('rejects non-orthogonal walls', () => {
    const g = square();
    g.nodes.n1 = { x: 4100, y: 10 };
    expect(() => wallShape(g, topologyOf(g), 'w0')).toThrow(/axis-aligned/);
  });
});

describe('graph ops', () => {
  let counter = 0;
  const ids = () => `id${counter++}`;

  it('adds a chain and reuses coincident nodes', () => {
    const g = square();
    const r = addWallChain(
      g,
      [
        { x: 4100, y: 0 },
        { x: 4100, y: -2000 },
        { x: 6000, y: -2000 },
      ],
      100,
      ids,
    );
    expect(r.nodeIds[0]).toBe('n1');
    expect(Object.keys(r.nodes)).toHaveLength(2);
    expect(Object.keys(r.walls)).toHaveLength(2);
  });

  it('skips zero-length and duplicate walls', () => {
    const g = square();
    const r = addWallChain(
      g,
      [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 4100, y: 0 },
        { x: 4100, y: 5 },
      ],
      100,
      ids,
    );
    expect(Object.keys(r.walls)).toHaveLength(0);
  });

  it('splits a wall at a point', () => {
    const g = square();
    const s = splitWallAt(g, 'w0', { x: 2000, y: 0 }, 'mid', 'new')!;
    expect(s.node).toEqual({ x: 2000, y: 0 });
    expect(s.shortened).toMatchObject({ id: 'w0', b: 'mid' });
    expect(s.added).toMatchObject({ id: 'new', a: 'mid', b: 'n1' });
    expect(s.u).toBe(2000);
    expect(splitWallAt(g, 'w0', { x: 3, y: 0 }, 'mid', 'new')).toBeNull();
    expect(splitWallAt(g, 'ghost', { x: 3, y: 0 }, 'mid', 'new')).toBeNull();
  });

  it('lists walls at nodes and orphaned nodes', () => {
    const g = square();
    expect(wallsAtNode(g, 'n0').sort()).toEqual(['w0', 'w3']);
    expect(orphanNodes(g, new Set(['w0', 'w1', 'w2', 'w3']))).toHaveLength(4);
    expect(orphanNodes(g, new Set(['w0']))).toEqual([]);
  });
});

describe('growSideOf and collinearWallIds', () => {
  const g = twoRooms();
  const sides = roomSidesByWall(g, detectRooms(g));

  it('grows on both sides when rooms are on both faces', () => {
    expect(growSideOf({}, sides.get('MD'))).toBe('both');
  });

  it('grows outside when only one face has a room', () => {
    // AM runs +x with its room below (y down), which is the right face; outside is left.
    expect(sides.get('AM')).toEqual({ left: false, right: true });
    expect(growSideOf({}, sides.get('AM'))).toBe('left');
    // DE runs -x with its room above, which is its right face too.
    expect(growSideOf({}, { left: true, right: false })).toBe('right');
  });

  it('keeps the centre for a wall with no room, and honours an explicit choice', () => {
    expect(growSideOf({}, undefined)).toBe('both');
    expect(growSideOf({}, { left: false, right: false })).toBe('both');
    expect(growSideOf({ grow: 'right' }, sides.get('AM'))).toBe('right');
    expect(growSideOf({ grow: 'both' }, sides.get('AM'))).toBe('both');
  });

  it('finds the walls of one straight line', () => {
    expect(collinearWallIds(g, 'AM').sort()).toEqual(['AM', 'MB']);
    expect(collinearWallIds(g, 'MD')).toEqual(['MD']);
    expect(collinearWallIds(g, 'nope')).toEqual([]);
  });
});

describe('faceRoomsByWall', () => {
  it('tags the room on each face and agrees with roomSidesByWall', () => {
    const g = twoRooms();
    const rooms = detectRooms(g);
    const faces = faceRoomsByWall(g, rooms, (r) => (r.wallIds.includes('AM') ? 'A' : 'B'));
    expect(faces.get('AM')).toEqual({ left: null, right: 'A' });
    expect(faces.get('MB')).toEqual({ left: null, right: 'B' });
    const md = faces.get('MD')!;
    expect([md.left, md.right].sort()).toEqual(['A', 'B']);
    const sides = roomSidesByWall(g, rooms);
    for (const [id, f] of faces) {
      expect(sides.get(id)).toEqual({ left: f.left !== null, right: f.right !== null });
    }
  });
});

describe('oneSidedThickness', () => {
  const sidesOf = (g: GraphIn) => {
    const s = roomSidesByWall(g, detectRooms(g));
    return (id: string) => s.get(id);
  };
  const none = () => undefined;
  const input = (
    g: GraphIn,
    wallId: string,
    growing: 'left' | 'right',
    delta: number,
    storedGrow: (id: string) => 'left' | 'right' | 'both' | undefined = none,
  ) => ({ wallId, growing, delta, roomSides: sidesOf(g), storedGrow });

  it('shifts the whole line delta / 2 towards the growing side', () => {
    const g = twoRooms();
    // AM runs +x; its left face looks up (-y), where no room lies.
    const r = oneSidedThickness(g, input(g, 'AM', 'left', 100));
    if ('error' in r) throw new Error(r.error);
    expect([...r.line].sort()).toEqual(['AM', 'MB']);
    expect(r.moved.A).toEqual({ x: 0, y: -50 });
    expect(r.moved.M).toEqual({ x: 2000, y: -50 });
    expect(r.moved.B).toEqual({ x: 4000, y: -50 });
  });

  it('does not let the selected wall own room block it', () => {
    const g = twoRooms();
    // MD has a room on both faces; the line is MD alone.
    const r = oneSidedThickness(g, input(g, 'MD', 'left', 100));
    expect('error' in r).toBe(false);
    if (!('error' in r)) expect(r.moved.M).toEqual({ x: 2050, y: 0 });
  });

  it('is blocked by a neighbour with a room on the growing side', () => {
    const g = twoRooms();
    // AM grows down into room A; MB has room B on its down-looking face (its right face).
    const r = oneSidedThickness(g, input(g, 'AM', 'right', 100));
    expect(r).toEqual({ error: 'room', wallId: 'MB', face: 'right' });
    expect(lineBlocker(g, input(g, 'AM', 'left', 100))).toBeNull();
  });

  it('maps a neighbour drawn in the opposite direction', () => {
    const g = twoRooms();
    g.walls.MB = { id: 'MB', a: 'B', b: 'M', thickness: 100 };
    const r = oneSidedThickness(g, input(g, 'AM', 'right', 100));
    expect(r).toEqual({ error: 'room', wallId: 'MB', face: 'left' });
    expect('error' in oneSidedThickness(g, input(g, 'AM', 'left', 100))).toBe(false);
  });

  it('allows it when the neighbour stored grow already points that way', () => {
    const g = twoRooms();
    const ok = oneSidedThickness(
      g,
      input(g, 'AM', 'right', 100, (id) => (id === 'MB' ? 'right' : undefined)),
    );
    expect('error' in ok).toBe(false);
    const wrong = oneSidedThickness(
      g,
      input(g, 'AM', 'right', 100, (id) => (id === 'MB' ? 'left' : undefined)),
    );
    expect('error' in wrong).toBe(true);
    g.walls.MB = { id: 'MB', a: 'B', b: 'M', thickness: 100 };
    const rev = oneSidedThickness(
      g,
      input(g, 'AM', 'right', 100, (id) => (id === 'MB' ? 'left' : undefined)),
    );
    expect('error' in rev).toBe(false);
  });

  it('names the wall that would drop under 20 mm', () => {
    const g = twoRooms();
    g.walls.MB!.thickness = 20;
    expect(oneSidedThickness(g, input(g, 'AM', 'left', -50))).toEqual({
      error: 'too-thin',
      wallId: 'MB',
    });
  });

  it('checks rooms before thickness, and reports an invalid move', () => {
    const g = twoRooms();
    g.walls.MB!.thickness = 20;
    expect(oneSidedThickness(g, input(g, 'AM', 'right', -50))).toMatchObject({ error: 'room' });
    const g2 = twoRooms();
    const r = oneSidedThickness(g2, {
      wallId: 'AM',
      growing: 'right',
      delta: 6000,
      roomSides: none,
      storedGrow: none,
    });
    expect(r).toMatchObject({ error: 'move' });
    expect(oneSidedThickness(g2, input(g2, 'ghost', 'left', 10))).toMatchObject({ error: 'move' });
    expect(lineBlocker(g2, input(g2, 'ghost', 'left', 10))).toBeNull();
  });
});
