import { describe, expect, it } from 'vitest';
import { MOON_TINT, kelvinToLinearRgb, tintRgb } from '@rp/geometry';
import { createEmptyProject } from '@rp/schema';
import { chooseCasters, sameSet, type CasterCandidate } from './casters';
import { CITIES, cityAt } from './cities';
import {
  CANDELA_SCALE,
  LAMP_LUMENS,
  STRIP_LUMINANCE,
  isLit,
  lampColour,
  lampIntensity,
} from './lampLight';
import { LAMP_SHADOW_MAX, QUALITY_LEVELS } from './quality';
import {
  EVENING_SUN,
  HEMI_BASE,
  MOOD_AMBIENT,
  MOON_PEAK,
  SUN_PEAK,
  projectBounds,
  shadowFit,
  skyRig,
} from './rig';

const at = (id: string, strength: number, x: number, z = 0): CasterCandidate => ({
  id,
  strength,
  x,
  y: 0,
  z,
});
const ORIGIN = { x: 0, y: 0, z: 0 };

describe('chooseCasters', () => {
  it('lets every lamp cast when there is room under the cap', () => {
    const c = [at('a', 1, 1), at('b', 1, 2)];
    expect([...chooseCasters(c, ORIGIN, 4, new Set())].sort()).toEqual(['a', 'b']);
    expect([...chooseCasters(c, ORIGIN, Infinity, new Set())].sort()).toEqual(['a', 'b']);
  });

  it('casts nothing for a cap of zero or no lamps', () => {
    expect(chooseCasters([at('a', 1, 1)], ORIGIN, 0, new Set()).size).toBe(0);
    expect(chooseCasters([at('a', 1, 1)], ORIGIN, -1, new Set()).size).toBe(0);
    expect(chooseCasters([], ORIGIN, 3, new Set()).size).toBe(0);
  });

  it('picks by strength over squared distance to the target', () => {
    const c = [at('near', 1, 1), at('far', 1, 5), at('bright-far', 40, 5)];
    // scores: near 1, far 0.04, bright-far 1.6
    expect([...chooseCasters(c, ORIGIN, 2, new Set())].sort()).toEqual(['bright-far', 'near']);
    expect([...chooseCasters(c, ORIGIN, 1, new Set())]).toEqual(['bright-far']);
  });

  it('moves with the target', () => {
    const c = [at('a', 1, -5), at('b', 1, 5)];
    expect([...chooseCasters(c, { x: 5, y: 0, z: 0 }, 1, new Set())]).toEqual(['b']);
    expect([...chooseCasters(c, { x: -5, y: 0, z: 0 }, 1, new Set())]).toEqual(['a']);
  });

  it('keeps the previous choice when scores tie, so nothing flickers', () => {
    const c = [at('a', 1, 2), at('b', 1, -2), at('c', 1, 2, 0)];
    c[2] = { ...c[2]!, x: 0, z: 2 };
    expect([...chooseCasters(c, ORIGIN, 1, new Set(['b']))]).toEqual(['b']);
    expect([...chooseCasters(c, ORIGIN, 1, new Set(['c']))]).toEqual(['c']);
    // no history: a stable order by id
    expect([...chooseCasters(c, ORIGIN, 1, new Set())]).toEqual(['a']);
    // a real difference still wins over the previous choice
    const better = [at('a', 1, 1), at('b', 1, 2)];
    expect([...chooseCasters(better, ORIGIN, 1, new Set(['b']))]).toEqual(['a']);
  });

  it('does not divide by zero for a lamp at the target', () => {
    const picked = chooseCasters([at('on', 1, 0), at('off', 1, 3)], ORIGIN, 1, new Set());
    expect([...picked]).toEqual(['on']);
  });

  it('does not change the previous set', () => {
    const previous = new Set(['a']);
    chooseCasters([at('a', 1, 9), at('b', 1, 1)], ORIGIN, 1, previous);
    expect([...previous]).toEqual(['a']);
  });

  it('compares sets', () => {
    expect(sameSet(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true);
    expect(sameSet(new Set(['a']), new Set(['a', 'b']))).toBe(false);
    expect(sameSet(new Set(['a', 'c']), new Set(['a', 'b']))).toBe(false);
  });
});

describe('quality levels', () => {
  it('follows the technical spec table', () => {
    const rows = [1, 2, 3, 4, 5].map((q) => {
      const s = QUALITY_LEVELS[q as 1];
      return [q, s.dpr, s.casters, s.shadowMap];
    });
    expect(rows).toEqual([
      [1, 0.5, 1, 512],
      [2, 0.75, 2, 1024],
      [3, 1, 4, 2048],
      [4, 1, 8, 2048],
      [5, [1, 2], Infinity, 4096],
    ]);
    expect(QUALITY_LEVELS[1].shadowType).toBe('basic');
    expect(QUALITY_LEVELS[2].shadowType).toBe('pcf');
    expect(QUALITY_LEVELS[5].radius).toBeGreaterThan(QUALITY_LEVELS[2].radius);
    expect(LAMP_SHADOW_MAX).toBe(1024);
  });
});

describe('lamp light', () => {
  const lamp = (over: Partial<Parameters<typeof lampIntensity>[0]> = {}) => ({
    kind: 'ceiling' as const,
    on: true,
    brightness: 1,
    ...over,
  });

  it('is zero for a lamp that is off or at brightness 0', () => {
    expect(lampIntensity(lamp({ on: false }))).toBe(0);
    expect(lampIntensity(lamp({ brightness: 0 }))).toBe(0);
    expect(isLit(lamp({ on: false }))).toBe(false);
    expect(isLit(lamp({ brightness: 0 }))).toBe(false);
    expect(isLit(lamp())).toBe(true);
  });

  it('turns lumens into candela with the documented scale for a point lamp', () => {
    expect(lampIntensity(lamp())).toBeCloseTo(
      (LAMP_LUMENS.ceiling * CANDELA_SCALE) / (4 * Math.PI),
      9,
    );
  });

  it('grows linearly with brightness', () => {
    expect(lampIntensity(lamp({ brightness: 0.5 }))).toBeCloseTo(lampIntensity(lamp()) / 2, 9);
  });

  it('concentrates a cone: a narrow beam is stronger than a wide one', () => {
    const narrow = lampIntensity(lamp({ kind: 'spot', beamAngle: 25 }));
    const wide = lampIntensity(lamp({ kind: 'spot', beamAngle: 90 }));
    expect(narrow).toBeGreaterThan(wide);
    expect(lampIntensity(lamp({ kind: 'pendant', beamAngle: 90 }))).toBeGreaterThan(0);
  });

  it('stops concentrating below 20 degrees, so a pinpoint beam does not blow up', () => {
    const a = lampIntensity(lamp({ kind: 'spot', beamAngle: 10 }));
    const b = lampIntensity(lamp({ kind: 'spot', beamAngle: 20 }));
    expect(a).toBe(b);
  });

  it('uses the default beam when none is stored', () => {
    expect(lampIntensity(lamp({ kind: 'spot' }))).toBe(
      lampIntensity(lamp({ kind: 'spot', beamAngle: 45 })),
    );
  });

  it('gives an LED strip a luminance, not a candela', () => {
    expect(lampIntensity(lamp({ kind: 'strip' }))).toBe(STRIP_LUMINANCE);
    expect(lampIntensity(lamp({ kind: 'strip', brightness: 0.5 }))).toBe(STRIP_LUMINANCE / 2);
  });

  it('colours a lamp by its temperature, bluer for Moon', () => {
    expect(lampColour({ preset: 'warm', kelvin: 2700 })).toEqual(kelvinToLinearRgb(2700));
    expect(lampColour({ preset: 'custom', kelvin: 4100 })).toEqual(kelvinToLinearRgb(4100));
    expect(lampColour({ preset: 'moon', kelvin: 4100 })).toEqual(
      tintRgb(kelvinToLinearRgb(4100), MOON_TINT),
    );
  });
});

describe('skyRig', () => {
  const site = createEmptyProject('x').site; // Bangkok
  const noon = '2026-03-20T05:00:00.000Z'; // 12:00 Bangkok, sun high
  const dusk = '2026-03-20T11:00:00.000Z'; // 18:00 Bangkok, sun low
  const night = '2026-03-20T15:00:00.000Z'; // 22:00 Bangkok
  const rig = (mood: 'day' | 'evening' | 'night', t: string) => skyRig(site, mood, t);

  it('scales the ambient light by the mood: 1.0, 0.25 and 0.02 of the base', () => {
    expect(MOOD_AMBIENT).toEqual({ day: 1, evening: 0.25, night: 0.02 });
    expect(rig('day', noon).ambient).toBeCloseTo(HEMI_BASE, 12);
    expect(rig('evening', noon).ambient).toBeCloseTo(HEMI_BASE * 0.25, 12);
    expect(rig('night', noon).ambient).toBeCloseTo(HEMI_BASE * 0.02, 12);
  });

  it('lights with the full sun at noon in Day, high and neutral', () => {
    const r = rig('day', noon);
    expect(r.sun.active).toBe(true);
    expect(r.sun.intensity).toBeCloseTo(SUN_PEAK, 9);
    expect(r.sun.dir.y).toBeGreaterThan(0.9);
    expect(r.moon.active).toBe(false);
    expect(r.sunElevation!).toBeGreaterThan(70);
  });

  it('dims the sun in Evening and turns it off in Night', () => {
    expect(rig('evening', noon).sun.intensity).toBeCloseTo(SUN_PEAK * EVENING_SUN, 9);
    const n = rig('night', noon);
    expect(n.sun.active).toBe(false);
    expect(n.sun.intensity).toBe(0);
  });

  it('is warmer and weaker low in the sky than at noon', () => {
    const low = rig('day', dusk).sun;
    const high = rig('day', noon).sun;
    expect(low.active).toBe(true);
    expect(low.intensity).toBeLessThan(high.intensity);
    expect(low.colour.b / low.colour.r).toBeLessThan(high.colour.b / high.colour.r);
  });

  it('has no sun below the horizon', () => {
    const r = rig('day', night);
    expect(r.sun.active).toBe(false);
    expect(r.sunElevation!).toBeLessThan(0);
  });

  it('lets the moon light the room only when the sun does not', () => {
    // find an hour of the night with the moon up
    let found = false;
    for (let h = 12; h < 24; h++) {
      const t = `2026-03-20T${String(h).padStart(2, '0')}:00:00.000Z`;
      const r = rig('night', t);
      if (r.moon.active) {
        found = true;
        expect(r.moon.intensity).toBeGreaterThan(0);
        expect(r.moon.intensity).toBeLessThanOrEqual(MOON_PEAK);
        expect(r.moon.colour.b).toBeGreaterThan(r.moon.colour.r);
        expect(r.sun.active).toBe(false);
      }
      expect(rig('day', t).moon.active && rig('day', t).sun.active).toBe(false);
    }
    expect(found).toBe(true);
    // by day the moon is never added to the sun
    expect(rig('day', noon).moon.active).toBe(false);
  });

  it('is dark and quiet for an unreadable date', () => {
    const r = rig('day', 'later');
    expect(r.sun.active || r.moon.active).toBe(false);
    expect(r.sunElevation).toBeNull();
    expect(r.ambient).toBeCloseTo(HEMI_BASE, 12);
  });
});

describe('shadow fit', () => {
  const p = createEmptyProject('x');
  const lv = Object.keys(p.levels)[0]!;
  p.nodes.a = { id: 'a', levelId: lv, pos: { x: 0, y: 0 } };
  p.nodes.b = { id: 'b', levelId: lv, pos: { x: 4000, y: 3000 } };

  it('covers the nodes, the highest ceiling and a margin', () => {
    p.ceilings.c = {
      id: 'c',
      levelId: lv,
      polygon: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
      ],
      shape: { kind: 'flat', height: 3200 },
    };
    const b = projectBounds(p);
    expect(b).toEqual({ minX: -1500, maxX: 5500, minZ: -1500, maxZ: 4500, top: 3700 });
    delete p.ceilings.c;
    expect(projectBounds(p).top).toBe(3200);
  });

  it('counts a sloped ceiling by its highest point', () => {
    const q = createEmptyProject('y');
    q.nodes.a = { id: 'a', levelId: 'l', pos: { x: 0, y: 0 } };
    q.ceilings.s = {
      id: 's',
      levelId: 'l',
      polygon: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
      ],
      shape: {
        kind: 'plane',
        points: [
          { x: 0, y: 2500, z: 0 },
          { x: 1, y: 4100, z: 0 },
          { x: 1, y: 2500, z: 1 },
        ],
      },
    };
    expect(projectBounds(q).top).toBe(4600);
  });

  it('falls back to a default box with no walls', () => {
    const b = projectBounds(createEmptyProject('empty'));
    expect(b.maxX - b.minX).toBeGreaterThan(0);
  });

  it('encloses the whole bounding box for any sun direction', () => {
    const b = projectBounds(p);
    const corners = [b.minX, b.maxX].flatMap((x) =>
      [b.minZ, b.maxZ].flatMap((z) => [0, b.top].map((y) => [x / 1000, y / 1000, z / 1000])),
    );
    for (const dir of [
      { x: 0, y: 1, z: 0 },
      { x: 1, y: 0.1, z: 0 },
      { x: -0.6, y: 0.5, z: 0.62 },
    ]) {
      const len = Math.hypot(dir.x, dir.y, dir.z);
      const d = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
      const fit = shadowFit(b, d);
      for (const c of corners) {
        // distance from the box point to the light along the view axis and sideways
        const rel = [c[0]! - fit.position[0], c[1]! - fit.position[1], c[2]! - fit.position[2]];
        const along = -(rel[0]! * d.x + rel[1]! * d.y + rel[2]! * d.z);
        expect(along).toBeGreaterThanOrEqual(fit.near);
        expect(along).toBeLessThanOrEqual(fit.far);
        const side = Math.sqrt(
          Math.max(0, rel[0]! ** 2 + rel[1]! ** 2 + rel[2]! ** 2 - along ** 2),
        );
        expect(side).toBeLessThanOrEqual(fit.half * Math.SQRT2 + 1e-9);
      }
      // the light looks at the middle of the box
      expect(fit.target[0]).toBeCloseTo((b.minX + b.maxX) / 2000, 9);
    }
  });
});

describe('cities', () => {
  it('lists the eight built-in places with Bangkok first', () => {
    expect(CITIES.map((c) => c.name)).toEqual([
      'Bangkok',
      'Chiang Mai',
      'Phuket',
      'Singapore',
      'London',
      'New York',
      'Tokyo',
      'Sydney',
    ]);
  });

  it('finds the city for the coordinates, or none for a custom place', () => {
    expect(cityAt(13.7563, 100.5018)?.name).toBe('Bangkok');
    expect(cityAt(51.5, -0.13)?.name).toBe('London');
    expect(cityAt(10, 10)).toBeNull();
  });

  it('matches the default project site to Bangkok', () => {
    const s = createEmptyProject('x').site;
    expect(cityAt(s.lat, s.lng)?.name).toBe('Bangkok');
  });
});
