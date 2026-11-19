import { nearestCity, type City } from './cities';

/** How long to wait for the device before giving up, in ms. */
export const LOCATE_TIMEOUT_MS = 5000;

/**
 * Asks the device where it is, once, and returns only the nearest listed city. The coordinates
 * stay inside this function: they are not stored, logged or sent anywhere. It resolves to null,
 * and never throws, when geolocation is unsupported, denied, off or too slow. Call it from a
 * user gesture, because it may show the browser's permission prompt.
 */
export function locateNearestCity(): Promise<City | null> {
  return new Promise((resolve) => {
    try {
      const geo = typeof navigator === 'undefined' ? undefined : navigator.geolocation;
      if (!geo) return resolve(null);
      geo.getCurrentPosition(
        (pos) => {
          try {
            resolve(nearestCity(pos.coords.latitude, pos.coords.longitude));
          } catch {
            resolve(null);
          }
        },
        () => resolve(null),
        { timeout: LOCATE_TIMEOUT_MS, maximumAge: 600_000, enableHighAccuracy: false },
      );
    } catch {
      resolve(null);
    }
  });
}
