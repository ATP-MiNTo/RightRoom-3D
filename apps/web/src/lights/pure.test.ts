import { describe, expect, it } from 'vitest';
import { OrthographicCamera, Vector3 } from 'three';
import { MOON_TINT, kelvinToLinearRgb, tintRgb, type SkyOpening } from '@rp/geometry';
import { LAMP_LUMENS, createEmptyProject } from '@rp/schema';
import {
  SKY_LIGHT_MAX,
  chooseCasters,
  chooseSkyOpenings,
  sameSet,
  skyCap,
  type CasterCandidate,
} from './casters';
import { CITIES, cityAt } from './cities';
import {
  CANDELA_SCALE,
  STRIP_LUMINANCE_PER_LM_M,
  isLit,
  lampColour,
  lampIntensity,
  lampGlow,
  lampLuxBelow,
  lumensFromSlider,
  niceLumens,
  sliderFromLumens,
} from './lampLight';
import { LAMP_SHADOW_MAX, QUALITY_LEVELS } from './quality';
import {
  EVENING_SUN,
  HEMI_BASE,
  MOOD_SKY,
  MOON_PEAK,
  MOON_SKY,
  SKY_PEAK,
  SUN_PEAK,
  projectBounds,
  shadowFit,
  skyLevel,
  skyOpeningIntensity,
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
    lumens: LAMP_LUMENS.ceiling,
    ...over,
  });

  it('is zero for a lamp that is off', () => {
    expect(lampIntensity(lamp({ on: false }))).toBe(0);
    expect(isLit(lamp({ on: false }))).toBe(false);
    expect(isLit(lamp())).toBe(true);
  });

  it('turns lumens into candela with the documented scale for a point lamp', () => {
    expect(lampIntensity(lamp())).toBeCloseTo(
      (LAMP_LUMENS.ceiling * CANDELA_SCALE) / (4 * Math.PI),
      9,
    );
  });

  it('grows linearly with lumens', () => {
    expect(lampIntensity(lamp({ lumens: 800 }))).toBeCloseTo(lampIntensity(lamp()) / 2, 9);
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

  it('gives an LED strip a luminance per metre of its length, not a candela', () => {
    const base = lampIntensity(lamp({ kind: 'strip', lumens: 800 }));
    expect(base).toBeCloseTo(STRIP_LUMINANCE_PER_LM_M * 800, 9);
    expect(lampIntensity(lamp({ kind: 'strip', lumens: 400 }))).toBeCloseTo(base / 2, 9);
    // twice as long with the same lumens spreads them: half the luminance
    expect(lampIntensity(lamp({ kind: 'strip', lumens: 800, length: 2000 }))).toBeCloseTo(
      base / 2,
      9,
    );
    // lumens per metre kept: same luminance
    expect(lampIntensity(lamp({ kind: 'strip', lumens: 1600, length: 2000 }))).toBeCloseTo(base, 9);
  });

  it('colours a lamp by its temperature, bluer for Moon', () => {
    expect(lampColour({ preset: 'warm', kelvin: 2700 })).toEqual(kelvinToLinearRgb(2700));
    expect(lampColour({ preset: 'custom', kelvin: 4100 })).toEqual(kelvinToLinearRgb(4100));
    expect(lampColour({ preset: 'moon', kelvin: 4100 })).toEqual(
      tintRgb(kelvinToLinearRgb(4100), MOON_TINT),
    );
  });

  describe('calibration against the baseline ambient and the sky', () => {
    /** Scene irradiance on a floor point straight below a light `h` metres up. */
    const below = (cd: number, h: number) => cd / (h * h);
    const day = HEMI_BASE;

    it('lets a default ceiling lamp beat the baseline ambient and a window at noon', () => {
      const e = below(lampIntensity(lamp()), 2.65);
      expect(e).toBeGreaterThan(2 * day);
      // a reference window, seen from 2.5 m away on the axis (its light falls off with 1 / d)
      const window = skyOpeningIntensity(1, 1200, 1200) / 2.5;
      expect(window).toBeGreaterThan(0.5);
      expect(window).toBeLessThan(day * 1.5);
      expect(e).toBeGreaterThan(window);
    });

    it('leaves a moonlit window far dimmer than a lamp', () => {
      const moon = skyOpeningIntensity(skyLevel('night', -30, 1).level, 1200, 1200) / 2.5;
      expect(below(lampIntensity(lamp()), 2.65)).toBeGreaterThan(20 * moon);
    });

    it('makes the pool under a default spot and pendant much brighter than Day ambient', () => {
      const spot = below(lampIntensity(lamp({ kind: 'spot', lumens: LAMP_LUMENS.spot })), 2.6);
      const pendant = below(
        lampIntensity(lamp({ kind: 'pendant', lumens: LAMP_LUMENS.pendant, beamAngle: 90 })),
        2.1,
      );
      expect(spot).toBeGreaterThan(5 * day);
      expect(pendant).toBeGreaterThan(2 * day);
    });
  });

  it('makes the glow follow the log of the lumens from 0.5 to 2', () => {
    expect(lampGlow(50)).toBeCloseTo(0.5, 9);
    expect(lampGlow(20000)).toBeCloseTo(2, 9);
    expect(lampGlow(1)).toBeCloseTo(0.5, 9);
    expect(lampGlow(1e6)).toBeCloseTo(2, 9);
    expect(lampGlow(1000)).toBeGreaterThan(lampGlow(500));
  });

  it('maps the brightness slider to lumens on a log scale and back', () => {
    expect(lumensFromSlider(0)).toBe(50);
    expect(lumensFromSlider(1000)).toBe(20000);
    expect(sliderFromLumens(50)).toBe(0);
    expect(sliderFromLumens(20000)).toBe(1000);
    // the middle of the track is the geometric middle, not the arithmetic one
    expect(lumensFromSlider(500)).toBe(1000);
    for (const lm of [100, 450, 800, 1600, 5000, 12000]) {
      expect(Math.abs(lumensFromSlider(sliderFromLumens(lm)) - lm) / lm).toBeLessThan(0.02);
    }
    expect(sliderFromLumens(1)).toBe(0);
    expect(sliderFromLumens(1e9)).toBe(1000);
  });

  it('rounds lumens to figures a person would pick', () => {
    expect(niceLumens(52)).toBe(50);
    expect(niceLumens(333)).toBe(330);
    expect(niceLumens(1234)).toBe(1230);
    expect(niceLumens(3333)).toBe(3350);
    expect(niceLumens(1)).toBe(50);
    expect(niceLumens(99999)).toBe(20000);
  });

  describe('lux below the lamp', () => {
    const at = (over: Partial<Parameters<typeof lampLuxBelow>[0]> = {}) =>
      lampLuxBelow({
        kind: 'ceiling',
        lumens: 1600,
        position: { x: 0, y: 2650, z: 0 },
        ...over,
      });

    it('is E = lumens / (4 pi h^2) for a point lamp', () => {
      expect(at()).toBeCloseTo(1600 / (4 * Math.PI * 2.65 * 2.65), 6);
    });
    it('adds the lift of a floor lamp and rises with a tighter beam', () => {
      expect(at({ kind: 'floor', position: { x: 0, y: 0, z: 0 } })).toBeCloseTo(
        1600 / (4 * Math.PI * 1.5 * 1.5),
        6,
      );
      expect(
        at({ kind: 'spot', beamAngle: 30, position: { x: 0, y: 2670, z: 0 } }),
      ).toBeGreaterThan(at({ kind: 'spot', beamAngle: 90, position: { x: 0, y: 2670, z: 0 } }));
    });
    it('uses the area under a strip, which shortens with its length', () => {
      const short = at({ kind: 'strip', length: 500 });
      const long = at({ kind: 'strip', length: 4000 });
      expect(short).toBeGreaterThan(long);
      expect(at({ kind: 'strip' })).toBeCloseTo(1600 / ((1 + 2 * 2.65) * 2 * 2.65), 6);
    });
  });
});

describe('skyRig', () => {
  const site = createEmptyProject('x').site; // Bangkok
  const noon = '2026-03-20T05:00:00.000Z'; // 12:00 Bangkok, sun high
  const dusk = '2026-03-20T11:00:00.000Z'; // 18:00 Bangkok, sun low
  const night = '2026-03-20T15:00:00.000Z'; // 22:00 Bangkok
  const rig = (mood: 'day' | 'evening' | 'night', t: string, on = true) =>
    skyRig(site, mood, t, on);

  describe('environment light off', () => {
    it('gives the fixed Day baseline whatever the mood and time', () => {
      for (const mood of ['day', 'evening', 'night'] as const) {
        for (const t of [noon, dusk, night]) {
          expect(rig(mood, t, false).ambient).toBeCloseTo(HEMI_BASE, 12);
        }
      }
    });

    it('has no sun, moon or sky light', () => {
      for (const t of [noon, dusk, night]) {
        const r = rig('day', t, false);
        expect(r.sun.active).toBe(false);
        expect(r.sun.intensity).toBe(0);
        expect(r.moon.active).toBe(false);
        expect(r.sky.level).toBe(0);
      }
    });
  });

  describe('environment light on', () => {
    it('has no ambient at all, at any mood or time', () => {
      for (const mood of ['day', 'evening', 'night'] as const) {
        for (const t of [noon, dusk, night, 'later']) expect(rig(mood, t).ambient).toBe(0);
      }
    });

    it('lights with the full sun at noon in Day, high and neutral', () => {
      const r = rig('day', noon);
      expect(r.sun.active).toBe(true);
      expect(r.sun.intensity).toBeCloseTo(SUN_PEAK, 9);
      expect(r.sun.dir.y).toBeGreaterThan(0.9);
      expect(r.moon.active).toBe(false);
      expect(r.sunElevation!).toBeGreaterThan(70);
      expect(r.sky.level).toBeCloseTo(1, 9);
    });

    it('dims the sun and the sky in Evening and turns the sun off in Night', () => {
      const e = rig('evening', noon);
      expect(e.sun.intensity).toBeCloseTo(SUN_PEAK * EVENING_SUN, 9);
      expect(e.sky.level).toBeCloseTo(EVENING_SUN, 9);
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

    it('has no sun below the horizon, and only a faint sky', () => {
      const r = rig('day', night);
      expect(r.sun.active).toBe(false);
      expect(r.sunElevation!).toBeLessThan(0);
      expect(r.sky.level).toBeLessThanOrEqual(MOON_SKY);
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
          // moonlight gives the sky a small, bluish level
          expect(r.sky.level).toBeGreaterThan(0);
          expect(r.sky.level).toBeLessThanOrEqual(MOON_SKY);
          expect(r.sky.colour.b).toBeGreaterThan(r.sky.colour.r);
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
      expect(r.sky.level).toBe(0);
      expect(r.ambient).toBe(0);
    });
  });
});

describe('skyLevel', () => {
  it('follows the sun: full at 15 degrees and up, fading through twilight, none by -6', () => {
    expect(skyLevel('day', 60, 0).level).toBe(1);
    expect(skyLevel('day', 15, 0).level).toBe(1);
    const low = skyLevel('day', 0, 0).level;
    expect(low).toBeGreaterThan(0.1);
    expect(low).toBeLessThan(1);
    expect(skyLevel('day', -3, 0).level).toBeLessThan(low);
    expect(skyLevel('day', -6, 0).level).toBe(0);
    expect(skyLevel('day', -40, 0).level).toBe(0);
  });

  it('scales by the mood: Day 1, Evening 0.35, Night 0', () => {
    expect(MOOD_SKY).toEqual({ day: 1, evening: EVENING_SUN, night: 0 });
    expect(skyLevel('evening', 60, 0).level).toBeCloseTo(EVENING_SUN, 9);
    expect(skyLevel('night', 60, 0).level).toBe(0);
  });

  it('gives a small moonlight, in proportion to the moon, and nothing for no moon', () => {
    expect(skyLevel('night', -30, 1).level).toBeCloseTo(MOON_SKY, 9);
    expect(skyLevel('night', -30, 0.5).level).toBeCloseTo(MOON_SKY / 2, 9);
    expect(skyLevel('night', -30, 0).level).toBe(0);
    expect(MOON_SKY).toBeLessThan(0.1);
  });

  it('adds moonlight to daylight, capped at 1', () => {
    expect(skyLevel('day', 60, 1).level).toBe(1);
    expect(skyLevel('evening', 60, 1).level).toBeCloseTo(EVENING_SUN + MOON_SKY, 9);
  });

  it('is white-blue by day and bluer still by moon, and level 0 when unknown', () => {
    const d = skyLevel('day', 60, 0).colour;
    const m = skyLevel('night', -30, 1).colour;
    expect(d.b).toBeGreaterThanOrEqual(d.r);
    expect(m.b / m.r).toBeGreaterThan(d.b / d.r);
    const unknown = skyLevel('day', null, 0);
    expect(unknown.level).toBe(0);
  });

  it('is brighter for a larger window, within limits', () => {
    const ref = skyOpeningIntensity(1, 1200, 1200);
    expect(ref).toBeCloseTo(SKY_PEAK, 9);
    expect(skyOpeningIntensity(1, 2400, 1200)).toBeCloseTo(SKY_PEAK * 2, 9);
    expect(skyOpeningIntensity(1, 10000, 3000)).toBeCloseTo(SKY_PEAK * 3, 9);
    expect(skyOpeningIntensity(1, 200, 200)).toBeCloseTo(SKY_PEAK * 0.5, 9);
    expect(skyOpeningIntensity(0.5, 1200, 1200)).toBeCloseTo(SKY_PEAK / 2, 9);
    expect(skyOpeningIntensity(0, 1200, 1200)).toBe(0);
  });

  it('dims a window by its glass opacity: clear is unchanged, solid gives nothing', () => {
    const clear = skyOpeningIntensity(1, 1200, 1200);
    expect(skyOpeningIntensity(1, 1200, 1200, 0)).toBe(clear);
    expect(skyOpeningIntensity(1, 1200, 1200, 100)).toBe(0);
    expect(skyOpeningIntensity(1, 1200, 1200, 25)).toBeCloseTo(clear * 0.75, 9);
    expect(skyOpeningIntensity(1, 1200, 1200, 50)).toBeCloseTo(clear / 2, 9);
    // the area limits still apply before the dimming
    expect(skyOpeningIntensity(1, 10000, 3000, 50)).toBeCloseTo(SKY_PEAK * 1.5, 9);
    // out-of-range values are clamped rather than made negative or brighter
    expect(skyOpeningIntensity(1, 1200, 1200, 150)).toBe(0);
    expect(skyOpeningIntensity(1, 1200, 1200, -20)).toBe(clear);
  });
});

describe('sky light budget', () => {
  const win = (id: string, x: number, y = 0): SkyOpening => ({
    id,
    x,
    y,
    z: 1500,
    nx: 0,
    ny: 1,
    width: 1200,
    height: 1200,
    opacity: 0,
  });

  it('gives windows half of what the sun and moon leave, at least one, at most eight', () => {
    expect(skyCap(1, 0)).toBe(1);
    expect(skyCap(1, 1)).toBe(1);
    expect(skyCap(2, 1)).toBe(1);
    expect(skyCap(4, 1)).toBe(2);
    expect(skyCap(4, 0)).toBe(2);
    expect(skyCap(8, 1)).toBe(4);
    expect(skyCap(Infinity, 1)).toBe(SKY_LIGHT_MAX);
    expect(SKY_LIGHT_MAX).toBe(8);
  });

  it('follows the quality table', () => {
    expect([1, 2, 3, 4, 5].map((q) => skyCap(QUALITY_LEVELS[q as 1].casters, 1))).toEqual([
      1, 1, 2, 4, 8,
    ]);
  });

  it('picks the windows nearest the target, in metres', () => {
    const o = [win('far', 9000), win('near', 1000), win('mid', 4000)];
    expect([...chooseSkyOpenings(o, ORIGIN, 2, new Set())].sort()).toEqual(['mid', 'near']);
    // plan y (mm) is world z, so the target's z counts
    const target = { x: 0, y: 0, z: 9 };
    expect([
      ...chooseSkyOpenings([win('a', 0, 9000), win('b', 0, 0)], target, 1, new Set()),
    ]).toEqual(['a']);
  });

  it('takes every window under the cap, none for a cap of zero', () => {
    const o = [win('a', 1000), win('b', 2000)];
    expect(chooseSkyOpenings(o, ORIGIN, 8, new Set()).size).toBe(2);
    expect(chooseSkyOpenings(o, ORIGIN, 0, new Set()).size).toBe(0);
    expect(chooseSkyOpenings([], ORIGIN, 3, new Set()).size).toBe(0);
  });

  it('keeps the previous choice for equal distances', () => {
    const o = [win('a', 1000), win('b', -1000)];
    expect([...chooseSkyOpenings(o, ORIGIN, 1, new Set(['b']))]).toEqual(['b']);
    expect([...chooseSkyOpenings(o, ORIGIN, 1, new Set(['a']))]).toEqual(['a']);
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

  it('encloses the whole bounding box for any sun direction, tighter than a sphere', () => {
    const b = projectBounds(p);
    const corners = [b.minX, b.maxX].flatMap((x) =>
      [b.minZ, b.maxZ].flatMap((z) =>
        [0, b.top].map((y) => new Vector3(x, y, z).divideScalar(1000)),
      ),
    );
    const sphere = Math.hypot(b.maxX - b.minX, b.top, b.maxZ - b.minZ) / 2000;
    for (const dir of [
      { x: 0, y: 1, z: 0 },
      { x: 1, y: 0.1, z: 0 },
      { x: -0.6, y: 0.5, z: 0.62 },
      { x: 0, y: 0.3, z: -1 },
    ]) {
      const len = Math.hypot(dir.x, dir.y, dir.z);
      const d = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
      const fit = shadowFit(b, d);
      // build the camera the way three does for the light, so the axes are the real ones
      const cam = new OrthographicCamera(
        fit.left,
        fit.right,
        fit.top,
        fit.bottom,
        fit.near,
        fit.far,
      );
      cam.position.set(...fit.position);
      cam.lookAt(...fit.target);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      for (const c of corners) {
        const ndc = c.clone().project(cam);
        expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(ndc.z)).toBeLessThanOrEqual(1);
      }
      // the light looks at the middle of the box
      expect(fit.target[0]).toBeCloseTo((b.minX + b.maxX) / 2000, 9);
      // a texel covers no more floor than the old sphere's did
      expect(Math.max(fit.right - fit.left, fit.top - fit.bottom)).toBeLessThanOrEqual(
        2 * sphere + 1e-9,
      );
    }
  });

  it('fits a flat overhead light to the plan footprint', () => {
    const b = { minX: 0, maxX: 6000, minZ: 0, maxZ: 4000, top: 3000 };
    const fit = shadowFit(b, { x: 0, y: 1, z: 0 });
    expect(fit.right - fit.left).toBeCloseTo(6 + 0.2, 9);
    expect(fit.top - fit.bottom).toBeCloseTo(4 + 0.2, 9);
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
