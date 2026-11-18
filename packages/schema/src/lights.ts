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
