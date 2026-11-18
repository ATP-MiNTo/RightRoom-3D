import type { LightKind, LightPreset, LightSource } from './types';

/** Every lamp kind, in the order the toolbar lists them. */
export const LIGHT_KINDS: readonly LightKind[] = [
  'ceiling',
  'pendant',
  'wall',
  'floor',
  'table',
  'spot',
  'strip',
];

export const LIGHT_PRESETS: readonly LightPreset[] = ['warm', 'day', 'coolDay', 'moon', 'custom'];

/** Colour temperature in kelvin of each named preset (the Moon preset is also tinted blue when drawn). */
export const PRESET_KELVIN: Record<Exclude<LightPreset, 'custom'>, number> = {
  warm: 2700,
  day: 5000,
  coolDay: 6500,
  moon: 4100,
};

/** Luminous output of a lamp, in whole lumens (the flux a bulb is sold by). */
export const MIN_LUMENS = 50;
export const MAX_LUMENS = 20000;

/** What a new lamp of each kind puts out, in lumens (ordinary retail fittings). */
export const LAMP_LUMENS: Record<LightKind, number> = {
  ceiling: 1600,
  pendant: 800,
  wall: 600,
  floor: 1000,
  table: 450,
  spot: 500,
  strip: 800,
};

/** Spot aim: degrees from straight down towards the lamp's front (its yaw), 0 to 80. */
export const MIN_TILT = 0;
export const MAX_TILT = 80;

/** LED strip length in whole mm. A new strip is `DEFAULT_STRIP_LENGTH` long. */
export const MIN_STRIP_LENGTH = 100;
export const MAX_STRIP_LENGTH = 10000;
export const DEFAULT_STRIP_LENGTH = 1000;

export const MIN_KELVIN = 1800;
export const MAX_KELVIN = 10000;
export const MIN_BEAM_ANGLE = 10;
export const MAX_BEAM_ANGLE = 120;
export const DEFAULT_BEAM_ANGLE = 45;

/** Kinds that hang from or sit in the ceiling: their height comes from the ceiling above them. */
export const isCeilingKind = (kind: LightKind): boolean =>
  kind === 'ceiling' || kind === 'pendant' || kind === 'spot' || kind === 'strip';

/** Kinds with a beam angle (a cone of light rather than a point or a strip). */
export const hasBeamAngle = (kind: LightKind): boolean => kind === 'spot' || kind === 'pendant';

/** The beam angle in degrees; a missing value means the default. */
export const lightBeamAngle = (l: Pick<LightSource, 'beamAngle'>): number =>
  l.beamAngle ?? DEFAULT_BEAM_ANGLE;

/** Kinds with an aim (a tilt from straight down): only the spotlight. */
export const hasTilt = (kind: LightKind): boolean => kind === 'spot';

/** The spot's tilt in degrees; a missing value means straight down. */
export const lightTilt = (l: Pick<LightSource, 'tilt'>): number => l.tilt ?? 0;

/** The strip's length in mm; a missing value means the default. */
export const lightLength = (l: Pick<LightSource, 'length'>): number =>
  l.length ?? DEFAULT_STRIP_LENGTH;
