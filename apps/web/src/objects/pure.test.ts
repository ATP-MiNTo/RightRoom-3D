import { describe, expect, it } from 'vitest';
import { resolveResize, type PartIn } from '@rp/geometry';
import type { Id, PartShape, SceneObject } from '@rp/schema';
import { objectSize, partBox, shapeExtent, unionBox, fitShape, lArms, withLArm } from './partBox';
import { BLUEPRINTS, instantiatePreset, type PresetId } from './presets';
import { canGroup, clickTarget, expandToLeaves } from './selection';
import { addVec, alignAxis, normalizeDeg, rotateAbout, stepYaw } from './transform';

const at = { roomId: 'r1', variantId: 'v1', position: { x: 0, y: 0, z: 0 } };

describe('presets', () => {
  it.each(Object.keys(BLUEPRINTS) as PresetId[])(
    '%s has parts, a positive size and unique ids',
    (preset) => {
      const { object, parts } = instantiatePreset(preset, at);
      const size = objectSize(parts);
      expect(parts.length).toBeGreaterThan(0);
      expect(size.w).toBeGreaterThan(0);
      expect(size.d).toBeGreaterThan(0);
      expect(size.h).toBeGreaterThan(0);
      expect(new Set(parts.map((p) => p.id)).size).toBe(parts.length);
      expect(parts.every((p) => p.objectId === object.id)).toBe(true);
      expect(object.partIds).toEqual(parts.map((p) => p.id));
    },
  );

  it('keeps every part inside the object bottom-centre origin', () => {
    const { parts } = instantiatePreset('cabinet', at);
    const box = unionBox(parts)!;
    expect(box.x.min).toBe(-box.x.max);
    expect(box.z.min).toBe(-box.z.max);
    expect(box.y.min).toBe(0);
  });

  it('widens the cabinet from 80 to 120 cm with 5 cm legs on the corners and an even door gap', () => {
    const { parts } = instantiatePreset('cabinet', at);
    const old = objectSize(parts);
    expect(old.w).toBe(800);
    const input: PartIn[] = parts.map((p) => ({
      id: p.id,
      box: partBox(p),
      resize: p.resize,
      ...(p.splitGroup ? { splitGroup: p.splitGroup } : {}),
    }));
    const { parts: out, warnings } = resolveResize(input, old, { ...old, w: 1200 });
    expect(warnings).toEqual([]);
    const byName = (n: string) => out[parts.find((p) => p.name === n)!.id]!;
    for (const n of ['Leg front-left', 'Leg back-left']) {
      expect(byName(n).x.max - byName(n).x.min).toBe(50);
      expect(byName(n).x.min).toBe(-600);
    }
    for (const n of ['Leg front-right', 'Leg back-right']) {
      expect(byName(n).x.max - byName(n).x.min).toBe(50);
      expect(byName(n).x.max).toBe(600);
    }
    const l = byName('Door left');
    const r = byName('Door right');
    expect(l.x.max - l.x.min).toBe(r.x.max - r.x.min);
    expect(r.x.min - l.x.max).toBe(4);
  });
});

describe('part boxes', () => {
  it('reports extents for every shape kind', () => {
    expect(shapeExtent({ kind: 'box', size: { x: 1, y: 2, z: 3 } })).toEqual({ x: 1, y: 2, z: 3 });
    expect(shapeExtent({ kind: 'cylinder', radius: 100, height: 500 })).toEqual({
      x: 200,
      y: 500,
      z: 200,
    });
    expect(
      shapeExtent({ kind: 'lshape', size: { x: 4, y: 5, z: 6 }, cut: { x: 1, y: 1 } }),
    ).toEqual({ x: 4, y: 5, z: 6 });
  });

  it('fits a shape to a new extent', () => {
    expect(fitShape({ kind: 'box', size: { x: 1, y: 1, z: 1 } }, { x: 5, y: 6, z: 7 })).toEqual({
      kind: 'box',
      size: { x: 5, y: 6, z: 7 },
    });
    expect(
      fitShape({ kind: 'cylinder', radius: 100, height: 500 }, { x: 300, y: 700, z: 300 }),
    ).toMatchObject({ kind: 'cylinder', height: 700 });
  });

  describe('L-shape arms', () => {
    const l: Extract<PartShape, { kind: 'lshape' }> = {
      kind: 'lshape',
      size: { x: 1200, y: 400, z: 1200 },
      cut: { x: 800, y: 900 },
    };

    it('keeps the arm thicknesses when the bounding size changes', () => {
      expect(lArms(l)).toEqual({ vertical: 400, horizontal: 300 });
      const bigger = fitShape(l, { x: 2000, y: 400, z: 1500 }) as typeof l;
      expect(lArms(bigger)).toEqual({ vertical: 400, horizontal: 300 });
      expect(bigger.size).toEqual({ x: 2000, y: 400, z: 1500 });
      const smaller = fitShape(l, { x: 900, y: 400, z: 600 }) as typeof l;
      expect(lArms(smaller)).toEqual({ vertical: 400, horizontal: 300 });
    });

    it('clamps the cut when an arm no longer fits', () => {
      const tiny = fitShape(l, { x: 300, y: 400, z: 200 }) as typeof l;
      expect(tiny.cut).toEqual({ x: 1, y: 1 });
    });

    it('sets one arm and rejects values outside 1 mm to the size', () => {
      expect((withLArm(l, 'vertical', 500) as typeof l).cut).toEqual({ x: 700, y: 900 });
      expect((withLArm(l, 'horizontal', 200) as typeof l).cut).toEqual({ x: 800, y: 1000 });
      expect(withLArm(l, 'vertical', 0)).toBeNull();
      expect(withLArm(l, 'vertical', 1200)).toBeNull();
      expect(withLArm(l, 'horizontal', 1200)).toBeNull();
      expect(withLArm(l, 'horizontal', 1199)).not.toBeNull();
    });
  });

  it('returns null for no parts and a union otherwise', () => {
    expect(unionBox([])).toBeNull();
    const box = unionBox([
      { shape: { kind: 'box', size: { x: 100, y: 100, z: 100 } }, position: { x: 0, y: 50, z: 0 } },
      {
        shape: { kind: 'box', size: { x: 100, y: 100, z: 100 } },
        position: { x: 200, y: 50, z: 0 },
      },
    ])!;
    expect(box.x).toEqual({ min: -50, max: 250 });
    expect(objectSize([])).toEqual({ w: 0, d: 0, h: 0 });
  });
});

describe('transform', () => {
  it('normalises and steps yaw', () => {
    expect(normalizeDeg(-15)).toBe(345);
    expect(normalizeDeg(375)).toBe(15);
    expect(stepYaw(350, 15, 1)).toBe(5);
    expect(stepYaw(0, 15, -1)).toBe(345);
  });

  it('rotates a point about a centre in the yaw sense', () => {
    // yaw 90 sends local +x to plan (0, -1)
    expect(rotateAbout({ x: 100, z: 0 }, { x: 0, z: 0 }, 90)).toEqual({ x: 0, z: -100 });
    expect(rotateAbout({ x: 10, z: 20 }, { x: 10, z: 20 }, 33)).toEqual({ x: 10, z: 20 });
  });

  it('aligns boxes on their min edge, centre and max edge', () => {
    const boxes = [
      { id: 'a', min: 0, max: 100 },
      { id: 'b', min: 300, max: 600 },
    ];
    expect(alignAxis(boxes, 'min')).toEqual({ a: 0, b: -300 });
    expect(alignAxis(boxes, 'max')).toEqual({ a: 500, b: 0 });
    expect(alignAxis(boxes, 'center')).toEqual({ a: 250, b: -150 });
    expect(alignAxis([], 'min')).toEqual({});
  });

  it('adds partial vectors', () => {
    expect(addVec({ x: 1, y: 2, z: 3 }, { y: 10 })).toEqual({ x: 1, y: 12, z: 3 });
  });
});

const obj = (id: Id, extra: Partial<SceneObject> = {}): SceneObject => ({
  id,
  name: id,
  roomId: 'r1',
  variantId: 'v1',
  kind: 'furniture',
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  partIds: [],
  includeInPlanExport: true,
  locked: false,
  hidden: false,
  ...extra,
});

describe('selection', () => {
  const objects = {
    a: obj('a', { groupId: 'g' }),
    b: obj('b', { groupId: 'g' }),
    c: obj('c'),
    d: obj('d', { roomId: 'r2' }),
    g: obj('g', { childObjectIds: ['a', 'b'] }),
  };

  it('expands groups to their members and skips unknown ids', () => {
    expect(expandToLeaves(objects, ['g', 'c', 'missing'])).toEqual(['a', 'b', 'c']);
    expect(expandToLeaves(objects, ['a', 'g'])).toEqual(['a', 'b']);
  });

  it('clicking a member selects its group unless drilled in', () => {
    expect(clickTarget(objects, 'a', false)).toBe('g');
    expect(clickTarget(objects, 'a', true)).toBe('a');
    expect(clickTarget(objects, 'c', false)).toBe('c');
  });

  const why = (ids: string[]): string => {
    const r = canGroup(objects, ids);
    return r.ok ? '' : r.reason;
  };

  it('groups objects that stand outside every room with each other, not with roomed ones', () => {
    const loose = {
      x: obj('x'),
      y: obj('y'),
      z: obj('z'),
    };
    for (const o of [loose.x, loose.y, loose.z]) {
      delete o.roomId;
      delete o.variantId;
    }
    const all = { ...objects, ...loose };
    expect(canGroup(all, ['x', 'y', 'z'])).toEqual({ ok: true });
    const mixed = canGroup(all, ['x', 'c']);
    expect(mixed).toMatchObject({ ok: false });
    expect(mixed.ok ? '' : mixed.reason).toContain('rooms');
  });

  it('only groups two or more free objects of one room', () => {
    expect(canGroup(objects, ['c'])).toMatchObject({ ok: false });
    expect(why(['c', 'g'])).toContain('group');
    expect(why(['c', 'a'])).toContain('already');
    expect(why(['c', 'd'])).toContain('rooms');
    expect(canGroup(objects, ['c', 'x'])).toMatchObject({ ok: false });
    expect(canGroup({ ...objects, e: obj('e') }, ['c', 'e'])).toEqual({ ok: true });
  });
});
