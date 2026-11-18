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
