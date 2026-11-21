import { describe, expect, it } from 'vitest';
import { OrthographicCamera, Vector3 } from 'three';
import { MOON_TINT, kelvinToLinearRgb, tintRgb } from '@rp/geometry';
import { LAMP_LUMENS, createEmptyProject } from '@rp/schema';
import { chooseCasters, sameSet, type CasterCandidate } from './casters';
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
import { AO_SETTINGS, LAMP_SHADOW_MAX, QUALITY_LEVELS, SSR_SETTINGS, ssrLevelOf } from './quality';
import {
  EVENING_SUN,
  HEMI_BASE,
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

  it('draws ambient occlusion from level 3: light at 3, full at 4 and 5', () => {
    expect([1, 2, 3, 4, 5].map((q) => QUALITY_LEVELS[q as 1].ao)).toEqual([
      'none',
      'none',
      'low',
      'high',
      'high',
    ]);
    const { low, high } = AO_SETTINGS;
    // level 3 is the cheap variant: half resolution, fewer samples, FXAA (the spec's level 3)
    expect(low).toMatchObject({ halfRes: true, samples: 8, denoiseSamples: 4, antialias: 'fxaa' });
    expect(high).toMatchObject({
      halfRes: false,
      samples: 16,
      denoiseSamples: 8,
      antialias: 'smaa',
    });
    for (const s of [low, high]) {
      // a room-scale reach in metres, and a subtle strength
      expect(s.radius).toBeGreaterThanOrEqual(0.5);
      expect(s.radius).toBeLessThanOrEqual(1);
      expect(s.intensity).toBeGreaterThan(1);
      expect(s.intensity).toBeLessThanOrEqual(2.5);
      expect(s.distanceFalloff).toBeLessThanOrEqual(1);
    }
    expect(high.samples).toBeGreaterThan(low.samples);
    expect(high.radius).toBeGreaterThanOrEqual(low.radius);
  });

  it('draws screen-space reflections at levels 4 and 5 only', () => {
    expect([1, 2, 3, 4, 5].map((q) => QUALITY_LEVELS[q as 1].reflections)).toEqual([
      'none',
      'none',
      'none',
      'ssr',
      'ssr',
    ]);
    expect([1, 2, 3, 4, 5].map((q) => ssrLevelOf(q as 1))).toEqual([null, null, null, 4, 5]);
    // reflections need the effect composer, which only levels with ambient occlusion build
    for (const q of [4, 5] as const) expect(QUALITY_LEVELS[q].ao).not.toBe('none');
  });

  it('marches reflections at half resolution at 4 and full at 5, with more steps at 5', () => {
    const [four, five] = [SSR_SETTINGS[4], SSR_SETTINGS[5]];
    expect(four).toMatchObject({ halfRes: true, steps: 24, refineSteps: 4 });
    expect(five).toMatchObject({ halfRes: false, steps: 40, refineSteps: 6 });
    for (const s of [four, five]) {
      // rough surfaces (walls 0.9, floors 0.8, object parts 0.7) never reflect
      expect(s.maxRoughness).toBe(0.6);
      // a room-scale reach in metres, a thin hit shell and a narrow edge fade
      expect(s.maxDistance).toBeGreaterThanOrEqual(4);
      expect(s.maxDistance).toBeLessThanOrEqual(8);
      expect(s.thickness).toBeGreaterThan(0.05);
      expect(s.thickness).toBeLessThanOrEqual(0.15);
      expect(s.edgeFade).toBeGreaterThan(0);
      expect(s.edgeFade).toBeLessThanOrEqual(0.15);
      expect(s.blurRadius).toBeGreaterThan(0);
    }
    expect(five.steps).toBeGreaterThan(four.steps);
    expect(five.maxDistance).toBeGreaterThanOrEqual(four.maxDistance);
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

  describe('calibration against the baseline ambient', () => {
    /** Scene irradiance on a floor point straight below a light `h` metres up. */
    const below = (cd: number, h: number) => cd / (h * h);
    const day = HEMI_BASE;

    it('lets a default ceiling lamp beat the baseline ambient', () => {
      expect(below(lampIntensity(lamp()), 2.65)).toBeGreaterThan(2 * day);
    });

    it('leaves a moonlit floor clearly dimmer than a lamp', () => {
      // the moon's light on a floor from an elevation of 45 degrees
      const moon = MOON_PEAK * Math.sin(Math.PI / 4);
      expect(below(lampIntensity(lamp()), 2.65)).toBeGreaterThan(3 * moon);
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

    it('has no sun or moon', () => {
      for (const t of [noon, dusk, night]) {
        const r = rig('day', t, false);
        expect(r.sun.active).toBe(false);
        expect(r.sun.intensity).toBe(0);
        expect(r.moon.active).toBe(false);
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
    });

    it('dims the sun in Evening and turns the sun off in Night', () => {
      const e = rig('evening', noon);
      expect(e.sun.intensity).toBeCloseTo(SUN_PEAK * EVENING_SUN, 9);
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
      expect(r.ambient).toBe(0);
    });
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
