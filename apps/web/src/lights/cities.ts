/** The built-in places for the site picker. No network is used to look a place up. */
export interface City {
  name: string;
  lat: number;
  lng: number;
}

export const CITIES: readonly City[] = [
  { name: 'Bangkok', lat: 13.7563, lng: 100.5018 },
  { name: 'Chiang Mai', lat: 18.7883, lng: 98.9853 },
  { name: 'Phuket', lat: 7.8804, lng: 98.3923 },
  { name: 'Singapore', lat: 1.3521, lng: 103.8198 },
  { name: 'London', lat: 51.5074, lng: -0.1278 },
  { name: 'New York', lat: 40.7128, lng: -74.006 },
  { name: 'Tokyo', lat: 35.6762, lng: 139.6503 },
  { name: 'Sydney', lat: -33.8688, lng: 151.2093 },
];

/** The listed city the coordinates belong to (within 0.01 degree), or null for a custom place. */
export function cityAt(lat: number, lng: number): City | null {
  return CITIES.find((c) => Math.abs(c.lat - lat) < 0.01 && Math.abs(c.lng - lng) < 0.01) ?? null;
}

const EARTH_RADIUS_KM = 6371;
const rad = (deg: number): number => (deg * Math.PI) / 180;

/** Great-circle distance in km between two places (haversine). */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The listed city nearest to a place, by great-circle distance. */
export function nearestCity(lat: number, lng: number): City {
  let best = CITIES[0]!;
  let bestKm = Infinity;
  for (const c of CITIES) {
    const km = distanceKm(lat, lng, c.lat, c.lng);
    if (km < bestKm) {
      best = c;
      bestKm = km;
    }
  }
  return best;
}

/** The name of the site in use: its city, or "Custom site" with the rounded coordinates. */
export function siteName(lat: number, lng: number): string {
  const city = cityAt(lat, lng);
  return city ? city.name : `Custom site (${lat.toFixed(2)}, ${lng.toFixed(2)})`;
}
