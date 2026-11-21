import { describe, expect, it } from 'vitest';
import type { AxisRule, PartTemplate, Vec3 } from '@rp/schema';
import { flattenGroup, shapeExtent, templatesBox, type FlattenMember } from './flattenGroup';
import type { Box3 } from './resize';

const STRETCH: AxisRule = { mode: 'stretch', anchor: 'center' };
const FIXED_MIN: AxisRule = { mode: 'fixed', anchor: 'min' };
const box = (
  name: string,
  size: Vec3,
  position: Vec3,
  extra: Partial<PartTemplate> = {},
): PartTemplate => ({
  name,
  shape: { kind: 'box', size },
  position,
  rotation: { x: 0, y: 0, z: 0 },
  resize: { x: STRETCH, y: STRETCH, z: STRETCH },
  ...extra,
});

/** An asymmetric little cabinet: a carcass, a door on the +z side and a handle off to +x. */
const cabinetParts: PartTemplate[] = [
  box('Carcass', { x: 800, y: 700, z: 600 }, { x: 0, y: 350, z: 0 }),
  box(
    'Door',
    { x: 400, y: 600, z: 20 },
    { x: -200, y: 350, z: 310 },
    {
      splitGroup: 'doors',
      resize: { x: STRETCH, y: STRETCH, z: FIXED_MIN },
    },
  ),
  box('Handle', { x: 20, y: 100, z: 30 }, { x: 350, y: 500, z: 325 }),
  {
    name: 'Leg',
    shape: { kind: 'cylinder', radius: 25, height: 100 },
    position: { x: 300, y: -50, z: 200 },
    rotation: { x: 0, y: 0, z: 0 },
    resize: { x: FIXED_MIN, y: STRETCH, z: STRETCH },
  },
];

/** World box of a member's parts, worked out independently: mirror, then the yaw, then the move. */
function memberWorldBox(m: FlattenMember): Box3 {
  const t = (m.rotation.y * Math.PI) / 180;
  const out: Box3 = {
    x: { min: Infinity, max: -Infinity },
    y: { min: Infinity, max: -Infinity },
    z: { min: Infinity, max: -Infinity },
  };
  for (const part of m.parts) {
    const e = shapeExtent(part.shape);
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          let x = part.position.x + (sx * e.x) / 2;
          const y = part.position.y + (sy * e.y) / 2;
          const z = part.position.z + (sz * e.z) / 2;
          if (m.mirrorX) x = -x;
          // three.js rotation.y
          const wx = x * Math.cos(t) + z * Math.sin(t) + m.position.x;
          const wz = -x * Math.sin(t) + z * Math.cos(t) + m.position.z;
          const wy = y + m.position.y;
          out.x.min = Math.min(out.x.min, wx);
          out.x.max = Math.max(out.x.max, wx);
          out.y.min = Math.min(out.y.min, wy);
          out.y.max = Math.max(out.y.max, wy);
          out.z.min = Math.min(out.z.min, wz);
          out.z.max = Math.max(out.z.max, wz);
        }
  }
  return out;
}

const union = (boxes: Box3[]): Box3 => ({
  x: { min: Math.min(...boxes.map((b) => b.x.min)), max: Math.max(...boxes.map((b) => b.x.max)) },
  y: { min: Math.min(...boxes.map((b) => b.y.min)), max: Math.max(...boxes.map((b) => b.y.max)) },
  z: { min: Math.min(...boxes.map((b) => b.z.min)), max: Math.max(...boxes.map((b) => b.z.max)) },
});

const shifted = (b: Box3, d: Vec3): Box3 => ({
  x: { min: b.x.min + d.x, max: b.x.max + d.x },
  y: { min: b.y.min + d.y, max: b.y.max + d.y },
  z: { min: b.z.min + d.z, max: b.z.max + d.z },
});

const expectBoxClose = (a: Box3, b: Box3) => {
  for (const k of ['x', 'y', 'z'] as const) {
    expect(a[k].min).toBeCloseTo(b[k].min, 6);
    expect(a[k].max).toBeCloseTo(b[k].max, 6);
  }
};

const member = (
  name: string,
  position: Vec3,
  yaw: number,
  mirrorX = false,
  parts = cabinetParts,
): FlattenMember => ({
  name,
  position,
  rotation: { x: 0, y: yaw, z: 0 },
  ...(mirrorX ? { mirrorX } : {}),
  parts,
});

const errorOf = (r: ReturnType<typeof flattenGroup>): string => (r.ok ? '' : r.error);

describe('flattenGroup', () => {
  it.each([
    ['upright', 0, false],
    ['a quarter turn', 90, false],
    ['a half turn', 180, false],
    ['three quarter turns', 270, false],
    ['mirrored', 0, true],
    ['mirrored and turned', 90, true],
    ['mirrored and turned back', 270, true],
  ])(
    'places every part so the world bounds match the group (%s)',
    (_label, yaw: number, mirror: boolean) => {
      const centre = { x: 2000, y: 0, z: 1500 };
      const members = [
        member('A', { x: 1400, y: 0, z: 1500 }, yaw, mirror),
        member('B', { x: 2600, y: 150, z: 1300 }, (yaw + 90) % 360, !mirror),
      ];
      const r = flattenGroup(members, centre);
      if (!r.ok) throw new Error(r.error);
      // the copy placed at centre + offset covers exactly what the members covered
      const placed = shifted(templatesBox(r.parts), {
        x: centre.x + r.offset.x,
        y: centre.y,
        z: centre.z + r.offset.z,
      });
      expectBoxClose(placed, union(members.map(memberWorldBox)));
      // and each part lands where that member put it
      const perPart = r.parts.map((p) =>
        shifted(templatesBox([p]), { x: centre.x + r.offset.x, y: 0, z: centre.z + r.offset.z }),
      );
      const expected = members.flatMap((m) =>
        m.parts.map((part) => memberWorldBox({ ...m, parts: [part] })),
      );
      perPart.forEach((b, i) => expectBoxClose(b, expected[i]!));
    },
  );

  it('recentres on the footprint so the origin is its bottom centre', () => {
    const r = flattenGroup(
      [
        member('A', { x: 0, y: 0, z: 0 }, 0, false, [
          box('Big', { x: 1000, y: 100, z: 1000 }, { x: 0, y: 50, z: 0 }),
        ]),
        member('B', { x: 1000, y: 0, z: 0 }, 0, false, [
          box('Small', { x: 200, y: 100, z: 200 }, { x: 0, y: 50, z: 0 }),
        ]),
      ],
      { x: 500, y: 0, z: 0 },
    );
    if (!r.ok) throw new Error(r.error);
    const b = templatesBox(r.parts);
    expect((b.x.min + b.x.max) / 2).toBe(0);
    expect((b.z.min + b.z.max) / 2).toBe(0);
    expect(r.offset).toEqual({ x: -200, y: 0, z: 0 });
  });

  it('turns the resize rules with the parts and keeps split groups per member', () => {
    const r = flattenGroup(
      [member('A', { x: 0, y: 0, z: 0 }, 90), member('B', { x: 1000, y: 0, z: 0 }, 0)],
      { x: 500, y: 0, z: 0 },
    );
    if (!r.ok) throw new Error(r.error);
    const doorA = r.parts.find((p) => p.name === 'A: Door')!;
    // a quarter turn: the door's fixed depth (z) now runs along x, its width along -z
    expect(doorA.resize.x).toEqual(FIXED_MIN);
    expect(doorA.resize.z).toEqual(STRETCH);
    expect(doorA.shape).toEqual({ kind: 'box', size: { x: 20, y: 600, z: 400 } });
    expect(doorA.splitGroup).toBe('1:doors');
    expect(r.parts.find((p) => p.name === 'B: Door')!.splitGroup).toBe('2:doors');
    const legA = r.parts.find((p) => p.name === 'A: Leg')!;
    // the leg's fixed x rule pointed at min; after the turn it runs along -z, so it points at max
    expect(legA.resize.z).toEqual({ mode: 'fixed', anchor: 'max' });
  });

  it('flips anchors for a mirror', () => {
    const r = flattenGroup([member('A', { x: 0, y: 0, z: 0 }, 0, true)], { x: 0, y: 0, z: 0 });
    if (!r.ok) throw new Error(r.error);
    expect(r.parts.find((p) => p.name === 'Leg')!.resize.x).toEqual({
      mode: 'fixed',
      anchor: 'max',
    });
    // one member keeps its own names
    expect(r.parts.map((p) => p.name)).toEqual(cabinetParts.map((p) => p.name));
  });

  it('keeps any part of an unturned, unmirrored member as it is', () => {
    const mesh: PartTemplate = {
      name: 'Model',
      shape: { kind: 'mesh', assetId: 'abc', size: { x: 300, y: 300, z: 300 } },
      position: { x: 0, y: 150, z: 0 },
      rotation: { x: 0, y: 30, z: 0 },
      resize: { x: STRETCH, y: STRETCH, z: STRETCH },
    };
    const r = flattenGroup([member('M', { x: 100, y: 0, z: 0 }, 0, false, [mesh])], {
      x: 0,
      y: 0,
      z: 0,
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.parts[0]).toEqual({ ...mesh, position: { x: 0, y: 150, z: 0 } });
    expect(r.offset).toEqual({ x: 100, y: 0, z: 0 });
  });

  it('refuses members that lean or turn by other angles', () => {
    const lean = flattenGroup(
      [{ ...member('Chair', { x: 0, y: 0, z: 0 }, 0), rotation: { x: 10, y: 0, z: 0 } }],
      { x: 0, y: 0, z: 0 },
    );
    expect(errorOf(lean)).toContain('Chair leans');
    const turned = flattenGroup([member('Desk', { x: 0, y: 0, z: 0 }, 45)], { x: 0, y: 0, z: 0 });
    expect(errorOf(turned)).toContain('Desk is turned 45');
  });

  it.each(['wedge', 'lshape', 'mesh'] as const)(
    'refuses a turned or mirrored %s part, and a rotated part',
    (kind) => {
      const shape =
        kind === 'lshape'
          ? { kind, size: { x: 500, y: 100, z: 500 }, cut: { x: 200, y: 200 } }
          : kind === 'mesh'
            ? { kind, assetId: 'a', size: { x: 500, y: 100, z: 500 } }
            : { kind, size: { x: 500, y: 100, z: 500 } };
      const part = { ...box('P', { x: 1, y: 1, z: 1 }, { x: 0, y: 50, z: 0 }), shape };
      for (const [yaw, mirror] of [
        [90, false],
        [0, true],
      ] as const) {
        const r = flattenGroup([member('Odd', { x: 0, y: 0, z: 0 }, yaw, mirror, [part])], {
          x: 0,
          y: 0,
          z: 0,
        });
        expect(errorOf(r)).toContain(`part P (${kind})`);
      }
    },
  );

  it('refuses a turned box that has a rotation of its own', () => {
    const tilted = box(
      'Shelf',
      { x: 100, y: 10, z: 100 },
      { x: 0, y: 5, z: 0 },
      {
        rotation: { x: 0, y: 10, z: 0 },
      },
    );
    const r = flattenGroup([member('S', { x: 0, y: 0, z: 0 }, 180, false, [tilted])], {
      x: 0,
      y: 0,
      z: 0,
    });
    expect(r.ok).toBe(false);
  });

  it('refuses a group without parts', () => {
    expect(
      flattenGroup([member('E', { x: 0, y: 0, z: 0 }, 0, false, [])], { x: 0, y: 0, z: 0 }),
    ).toEqual({ ok: false, error: 'The group has no parts to save.' });
  });

  it('accepts swivels that are whole quarter turns written as 360 or -90', () => {
    expect(flattenGroup([member('A', { x: 0, y: 0, z: 0 }, 360)], { x: 0, y: 0, z: 0 }).ok).toBe(
      true,
    );
    expect(flattenGroup([member('A', { x: 0, y: 0, z: 0 }, -90)], { x: 0, y: 0, z: 0 }).ok).toBe(
      true,
    );
  });
});
