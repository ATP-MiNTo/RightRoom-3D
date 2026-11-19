import { getMoonIllumination, getMoonPosition, getPosition } from 'suncalc';

/** The site fields the sun and moon depend on. */
export interface SiteInput {
  lat: number;
  lng: number;
  /** Clockwise angle from plan-up to true north: north points along (sin n, -cos n) on the plan. */
  northDeg: number;
  /** A UTC instant, ISO 8601. */
  dateTime: string;
}

/**
 * A body in the sky. `azimuth` is the plan bearing of the body in degrees clockwise from plan-up
 * (the -y direction), in [0, 360): 0 is up the plan, 90 to the right, 180 down. `elevation` is in
 * degrees above the horizon, negative below it.
 */
export interface SkyBody {
  azimuth: number;
  elevation: number;
}

export interface SunMoon {
  sun: SkyBody;
  moon: SkyBody & {
    /** Lit fraction of the disc, 0 (new) to 1 (full). */
    fraction: number;
  };
}

const wrap360 = (d: number): number => ((d % 360) + 360) % 360;

/**
 * Where the sun and moon are for the site and instant. suncalc gives compass azimuths (clockwise
 * from north); adding the plan's north angle turns a compass bearing into a plan bearing, because
 * a body due north then lies along the plan's north arrow. With north up the plan (northDeg 0),
 * east is to the right, south down. Returns `null` for an unparsable date.
 */
export function sunMoonDirection(site: SiteInput): SunMoon | null {
  const at = new Date(site.dateTime);
  if (Number.isNaN(at.getTime())) return null;
  const sun = getPosition(at, site.lat, site.lng);
  const moon = getMoonPosition(at, site.lat, site.lng);
  return {
    sun: { azimuth: wrap360(sun.azimuth + site.northDeg), elevation: sun.altitude },
    moon: {
      azimuth: wrap360(moon.azimuth + site.northDeg),
      elevation: moon.altitude,
      fraction: getMoonIllumination(at).fraction,
    },
  };
}

/**
 * The unit vector from the scene to a body, in world axes: x right, y up, z is the plan's y (down
 * the plan). A body at plan bearing b and elevation e is at (cos e sin b, sin e, -cos e cos b).
 */
export function skyVector(body: SkyBody): { x: number; y: number; z: number } {
  const b = (body.azimuth * Math.PI) / 180;
  const e = (body.elevation * Math.PI) / 180;
  return { x: Math.cos(e) * Math.sin(b), y: Math.sin(e), z: -Math.cos(e) * Math.cos(b) };
}

/** Whole hours between UTC and the site's clock: one hour per 15 degrees of longitude, rounded. */
export const siteOffsetHours = (lng: number): number => Math.round(lng / 15);

const MIN_MS = 60_000;
const DAY_MIN = 1440;

/** The site's clock reading for a UTC instant: its calendar date and minutes since midnight. */
export function siteClock(dateTime: string, lng: number): { date: string; minutes: number } | null {
  const t = Date.parse(dateTime);
  if (Number.isNaN(t)) return null;
  const local = new Date(t + siteOffsetHours(lng) * 60 * MIN_MS);
  return {
    date: local.toISOString().slice(0, 10),
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

/** The UTC instant at which the site's clock shows `date` (YYYY-MM-DD) and `minutes`. */
export function fromSiteClock(date: string, minutes: number, lng: number): string | null {
  const midnight = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(midnight)) return null;
  const m = Math.min(DAY_MIN - 1, Math.max(0, Math.round(minutes)));
  return new Date(midnight + (m - siteOffsetHours(lng) * 60) * MIN_MS).toISOString();
}

/** `HH:MM` for minutes since midnight. */
export const formatClock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const smooth = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Sun elevation, in degrees, at and above which the sun is at full strength. */
export const SUN_FULL_ELEVATION = 15;

/** 0 at or below the horizon, rising smoothly to 1 at 15 degrees: the sun's strength share. */
export const sunStrength = (elevationDeg: number): number =>
  smooth(0, SUN_FULL_ELEVATION, elevationDeg);

/**
 * How much daylight the sky gives at a sun elevation: 0 once the sun is 6 degrees below the
 * horizon (end of civil twilight), 1 from 15 degrees up. Unlike the sun's own strength it
 * lingers a little after sunset and before sunrise.
 */
export const skyDaylight = (elevationDeg: number): number =>
  smooth(-6, SUN_FULL_ELEVATION, elevationDeg);

/** Sun colour temperature: orange at the horizon, neutral daylight from 40 degrees up. */
export const sunKelvin = (elevationDeg: number): number =>
  2200 + 3400 * smooth(0, 40, elevationDeg);

/** The moon's strength share: zero below the horizon or when new, up to 1 when full and high. */
export function moonStrength(elevationDeg: number, fraction: number): number {
  if (elevationDeg <= 0 || fraction <= 0) return 0;
  return smooth(0, 10, elevationDeg) * (0.3 + 0.7 * fraction);
}
