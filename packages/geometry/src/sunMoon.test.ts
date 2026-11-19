import { describe, expect, it } from 'vitest';
import {
  formatClock,
  fromSiteClock,
  moonStrength,
  siteClock,
  siteOffsetHours,
  skyDaylight,
  skyVector,
  sunKelvin,
  sunMoonDirection,
  sunStrength,
} from './sunMoon';

const BANGKOK = { lat: 13.7563, lng: 100.5018 };
const EQUINOX = '2026-03-20';
const at = (h: number, northDeg = 0) =>
  sunMoonDirection({
    ...BANGKOK,
    northDeg,
    dateTime: fromSiteClock(EQUINOX, h * 60, BANGKOK.lng)!,
  })!;

describe('site clock', () => {
  it('uses one hour per 15 degrees of longitude, rounded', () => {
    expect(siteOffsetHours(100.5018)).toBe(7);
    expect(siteOffsetHours(-74)).toBe(-5);
    expect(siteOffsetHours(0)).toBe(0);
    expect(siteOffsetHours(151.2)).toBe(10);
  });

  it('turns a site-local date and minutes into a UTC instant and back', () => {
    const iso = fromSiteClock('2026-03-20', 8 * 60 + 35, 100.5)!;
    expect(iso).toBe('2026-03-20T01:35:00.000Z');
    expect(siteClock(iso, 100.5)).toEqual({ date: '2026-03-20', minutes: 515 });
  });

  it('crosses midnight: 01:00 in Bangkok is still the previous UTC day', () => {
    expect(fromSiteClock('2026-03-20', 60, 100.5)).toBe('2026-03-19T18:00:00.000Z');
    expect(siteClock('2026-03-19T18:00:00.000Z', 100.5)).toEqual({
      date: '2026-03-20',
      minutes: 60,
    });
  });

  it('clamps minutes into the day and rejects bad input', () => {
    expect(fromSiteClock('2026-03-20', 5000, 0)).toBe('2026-03-20T23:59:00.000Z');
    expect(fromSiteClock('2026-03-20', -5, 0)).toBe('2026-03-20T00:00:00.000Z');
    expect(fromSiteClock('not a date', 60, 0)).toBeNull();
    expect(siteClock('nope', 0)).toBeNull();
  });

  it('formats minutes as HH:MM', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(515)).toBe('08:35');
    expect(formatClock(1435)).toBe('23:55');
  });
});

describe('sunMoonDirection', () => {
  it('puts the sun near the zenith, a little south, at Bangkok equinox noon', () => {
    const { sun } = at(12);
    expect(sun.elevation).toBeGreaterThan(70);
    // plan bearing 90..270 is the southern half (down the plan with north up)
    expect(sun.azimuth).toBeGreaterThan(90);
    expect(sun.azimuth).toBeLessThan(270);
    const v = skyVector(sun);
    expect(v.y).toBeGreaterThan(0.93);
    expect(v.z).toBeGreaterThan(0);
  });

  it('puts the morning sun in the east and the evening sun in the west', () => {
    const morning = at(8).sun;
    expect(morning.elevation).toBeGreaterThan(10);
    expect(morning.azimuth).toBeGreaterThan(70);
    expect(morning.azimuth).toBeLessThan(110);
    expect(skyVector(morning).x).toBeGreaterThan(0.8);

    const evening = at(17).sun;
    expect(evening.elevation).toBeGreaterThan(5);
    expect(evening.azimuth).toBeGreaterThan(250);
    expect(evening.azimuth).toBeLessThan(290);
    expect(skyVector(evening).x).toBeLessThan(-0.8);
  });

  it('has the sun below the horizon at midnight and just before dawn', () => {
    expect(at(0).sun.elevation).toBeLessThan(-60);
    expect(at(6).sun.elevation).toBeLessThan(0);
  });

  it('rotates every bearing by the north angle and keeps the elevation', () => {
    const a = at(8, 0).sun;
    const b = at(8, 90).sun;
    expect(b.elevation).toBeCloseTo(a.elevation, 9);
    expect((b.azimuth - a.azimuth + 360) % 360).toBeCloseTo(90, 9);
    // north up the plan puts the morning sun on the right; north to the right puts it below
    expect(skyVector(a).x).toBeGreaterThan(0.8);
    expect(skyVector(b).z).toBeGreaterThan(0.8);
    expect(at(8, 360).sun.azimuth).toBeCloseTo(a.azimuth, 9);
  });

  it('reports the moon with a lit fraction between 0 and 1', () => {
    const { moon } = at(20);
    expect(moon.fraction).toBeGreaterThanOrEqual(0);
    expect(moon.fraction).toBeLessThanOrEqual(1);
    expect(moon.azimuth).toBeGreaterThanOrEqual(0);
    expect(moon.azimuth).toBeLessThan(360);
  });

  it('sees a full moon near its maximum fraction', () => {
    // full moon of 2026-03-03
    const full = sunMoonDirection({ ...BANGKOK, northDeg: 0, dateTime: '2026-03-03T12:00:00Z' })!;
    expect(full.moon.fraction).toBeGreaterThan(0.95);
  });

  it('returns null for an unparsable date', () => {
    expect(sunMoonDirection({ ...BANGKOK, northDeg: 0, dateTime: 'soon' })).toBeNull();
  });
});

describe('skyVector', () => {
  it('is a unit vector in world axes', () => {
    const v = skyVector({ azimuth: 135, elevation: 30 });
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(1, 12);
    expect(skyVector({ azimuth: 0, elevation: 0 })).toEqual({ x: 0, y: 0, z: -1 });
    expect(skyVector({ azimuth: 0, elevation: 90 }).y).toBeCloseTo(1, 12);
  });
});

describe('strength and colour', () => {
  it('is zero at or below the horizon and one from 15 degrees', () => {
    expect(sunStrength(-10)).toBe(0);
    expect(sunStrength(0)).toBe(0);
    expect(sunStrength(7.5)).toBeCloseTo(0.5, 9);
    expect(sunStrength(15)).toBe(1);
    expect(sunStrength(80)).toBe(1);
  });

  it('is orange low in the sky and neutral high up', () => {
    expect(sunKelvin(0)).toBe(2200);
    expect(sunKelvin(40)).toBe(5600);
    expect(sunKelvin(90)).toBe(5600);
    expect(sunKelvin(20)).toBeGreaterThan(sunKelvin(5));
  });

  it('keeps some sky daylight until 6 degrees below the horizon', () => {
    expect(skyDaylight(-10)).toBe(0);
    expect(skyDaylight(-6)).toBe(0);
    expect(skyDaylight(0)).toBeGreaterThan(0.15);
    expect(skyDaylight(0)).toBeGreaterThan(sunStrength(0));
    expect(skyDaylight(15)).toBe(1);
    expect(skyDaylight(60)).toBe(1);
  });

  it('gives the moon no strength below the horizon or when new, more when fuller', () => {
    expect(moonStrength(-5, 1)).toBe(0);
    expect(moonStrength(40, 0)).toBe(0);
    expect(moonStrength(40, 1)).toBeCloseTo(1, 9);
    expect(moonStrength(40, 0.5)).toBeLessThan(moonStrength(40, 1));
    expect(moonStrength(5, 1)).toBeLessThan(moonStrength(40, 1));
  });
});
