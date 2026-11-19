import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITIES, distanceKm, nearestCity, siteName } from './cities';
import { LOCATE_TIMEOUT_MS, locateNearestCity } from './geolocate';
import { MOOD_HOURS, moodMinutes } from './rig';

describe('nearestCity', () => {
  it('returns each city for its own position', () => {
    for (const c of CITIES) expect(nearestCity(c.lat, c.lng)).toBe(c);
  });

  it('picks by great-circle distance, across the antimeridian too', () => {
    expect(nearestCity(14.5, 101).name).toBe('Bangkok');
    expect(nearestCity(18, 99.5).name).toBe('Chiang Mai');
    expect(nearestCity(48.85, 2.35).name).toBe('London');
    expect(nearestCity(-40, 175).name).toBe('Sydney');
    expect(nearestCity(40, -170).name).toBe('Tokyo');
  });

  it('measures distance in km', () => {
    expect(distanceKm(0, 0, 0, 0)).toBe(0);
    expect(distanceKm(0, 0, 0, 90)).toBeCloseTo(10007.5, 0);
    expect(distanceKm(51.5074, -0.1278, 40.7128, -74.006)).toBeGreaterThan(5500);
    expect(distanceKm(51.5074, -0.1278, 40.7128, -74.006)).toBeLessThan(5650);
  });
});

describe('siteName', () => {
  it('names a listed city, or a custom site with rounded coordinates', () => {
    expect(siteName(13.7563, 100.5018)).toBe('Bangkok');
    expect(siteName(10.123, 20.456)).toBe('Custom site (10.12, 20.46)');
  });
});

describe('MOOD_HOURS', () => {
  it('sets day to 08:00, evening to 18:00 and night to 22:00', () => {
    expect(MOOD_HOURS).toEqual({ day: 8, evening: 18, night: 22 });
    expect(moodMinutes('evening')).toBe(1080);
  });
});

describe('locateNearestCity', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('resolves to the nearest city and keeps only that', async () => {
    const get = vi.fn((ok: (p: unknown) => void, _no?: unknown, _opts?: unknown) =>
      ok({ coords: { latitude: 35, longitude: 139 } }),
    );
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: get } });
    expect(await locateNearestCity()).toMatchObject({ name: 'Tokyo' });
    expect(get.mock.calls[0]![2]).toMatchObject({ timeout: LOCATE_TIMEOUT_MS });
  });

  it('resolves to null when unsupported, denied or throwing', async () => {
    vi.stubGlobal('navigator', {});
    expect(await locateNearestCity()).toBeNull();
    vi.stubGlobal('navigator', {
      geolocation: { getCurrentPosition: (_ok: unknown, no: () => void) => no() },
    });
    expect(await locateNearestCity()).toBeNull();
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: () => {
          throw new Error('blocked');
        },
      },
    });
    expect(await locateNearestCity()).toBeNull();
  });
});
