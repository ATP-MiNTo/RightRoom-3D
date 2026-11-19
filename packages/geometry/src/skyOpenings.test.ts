import { describe, expect, it } from 'vitest';
import { SKY_INSET, skyOpenings, type SkyOpeningIn } from './skyOpenings';
import { chain } from './testUtils';

// a 4 m square room drawn clockwise on screen: n0 (0,0) -> n1 (4000,0) -> n2 (4000,4000) -> n3
const room = () =>
  chain([
    [0, 0],
    [4000, 0],
    [4000, 4000],
    [0, 4000],
  ]);
const win = (id: string, wallId: string, extra: Partial<SkyOpeningIn> = {}): SkyOpeningIn => ({
  id,
  wallId,
  kind: 'fixedWindow',
  offset: 1000,
  width: 1200,
  height: 1200,
  sill: 900,
  ...extra,
});

describe('skyOpenings', () => {
  it('finds a window in an exterior wall, just inside its outer face, facing into the room', () => {
    const [s] = skyOpenings(room(), [win('o', 'w0')]);
    // the top wall runs along +x; the room is below it (+y), so the outside is -y
    expect(s).toMatchObject({ id: 'o', x: 1600, z: 1500, nx: 0, ny: 1, width: 1200, height: 1200 });
    expect(s!.y).toBe(-100 / 2 + SKY_INSET);
  });

  it('faces inward on every side of the room', () => {
    const out = skyOpenings(room(), [
      win('top', 'w0'),
      win('right', 'w1'),
      win('bottom', 'w2'),
      win('left', 'w3'),
    ]);
    const by = Object.fromEntries(out.map((s) => [s.id, [s.nx, s.ny]]));
    expect(by).toEqual({ top: [0, 1], right: [-1, 0], bottom: [0, -1], left: [1, 0] });
    // the light sits between the wall's centre line and its outer face
    const right = out.find((s) => s.id === 'right')!;
    expect(right.x).toBe(4000 + 50 - SKY_INSET);
    expect(right.y).toBe(1000 + 600);
  });

  it('skips doors, which carry no glass', () => {
    const doors = (['swingDoor', 'slidingDoor', 'doubleDoor'] as const).map((kind, i) =>
      win(`d${i}`, 'w0', { kind }),
    );
    expect(skyOpenings(room(), doors)).toEqual([]);
  });

  it('keeps every window kind', () => {
    const kinds = (['fixedWindow', 'casementWindow', 'slidingWindow'] as const).map((kind, i) =>
      win(`k${i}`, 'w0', { kind, offset: 200 + i * 1200, width: 1000 }),
    );
    expect(skyOpenings(room(), kinds)).toHaveLength(3);
  });

  it('excludes a window in an interior wall, which has a room on both faces', () => {
    // two rooms side by side sharing the wall w1 (x = 4000)
    const g = chain(
      [
        [0, 0],
        [4000, 0],
        [8000, 0],
        [8000, 4000],
        [4000, 4000],
        [0, 4000],
      ],
      100,
      true,
    );
    // add the shared wall between n1 and n4
    g.walls.mid = { id: 'mid', a: 'n1', b: 'n4', thickness: 100 };
    const out = skyOpenings(g, [win('inner', 'mid', { offset: 1000 }), win('outer', 'w0')]);
    expect(out.map((s) => s.id)).toEqual(['outer']);
  });

  it('excludes a window in a wall that borders no room', () => {
    const g = room();
    g.nodes.f0 = { x: 6000, y: 0 };
    g.nodes.f1 = { x: 9000, y: 0 };
    g.walls.free = { id: 'free', a: 'f0', b: 'f1', thickness: 100 };
    expect(skyOpenings(g, [win('o', 'free')])).toEqual([]);
  });

  it('ignores an opening whose wall is gone and an empty list', () => {
    expect(skyOpenings(room(), [win('o', 'nope')])).toEqual([]);
    expect(skyOpenings(room(), [])).toEqual([]);
  });

  it('carries the glass opacity, which is 0 when none is stored', () => {
    const out = skyOpenings(room(), [
      win('a', 'w0'),
      win('b', 'w0', { offset: 2600, opacity: 30 }),
    ]);
    expect(out.map((o) => o.opacity)).toEqual([0, 30]);
  });

  it('gives no sky light through a solid pane', () => {
    const out = skyOpenings(room(), [
      win('a', 'w0', { opacity: 100 }),
      win('b', 'w0', { offset: 2600, opacity: 99 }),
    ]);
    expect(out.map((o) => o.id)).toEqual(['b']);
  });

  it('puts the light behind a shadow-casting pane on the interior face, so the pane does not shade it', () => {
    const at = (opacity: number) => skyOpenings(room(), [win('a', 'w0', { opacity })])[0]!;
    // the top wall's outside is -y: the clear pane's light is 10 mm in from the outer face
    expect(at(0).y).toBe(-50 + SKY_INSET);
    expect(at(47).y).toBe(-50 + SKY_INSET);
    // from the 50 percent bucket (48 rounds up) it sits 10 mm in from the room face
    expect(at(48).y).toBe(50 - SKY_INSET);
    expect(at(80).y).toBe(50 - SKY_INSET);
    expect(at(80)).toMatchObject({ nx: 0, ny: 1 });
  });
});
