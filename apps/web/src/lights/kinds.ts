import { DEFAULT_STRIP_LENGTH, PRESET_KELVIN, type LightKind, type LightPreset } from '@rp/schema';

/** The readable name of each lamp kind, in the order the toolbar lists them. */
export const LIGHT_KIND_LABEL: Record<LightKind, string> = {
  ceiling: 'Ceiling lamp',
  pendant: 'Pendant lamp',
  wall: 'Wall lamp',
  floor: 'Floor lamp',
  table: 'Table lamp',
  spot: 'Spotlight',
  strip: 'LED strip',
};

export const LIGHT_KIND_LIST = Object.entries(LIGHT_KIND_LABEL) as [LightKind, string][];

/** Preset names for the picker. */
export const LIGHT_PRESET_LABEL: Record<LightPreset, string> = {
  warm: `Warm (${PRESET_KELVIN.warm} K)`,
  day: `Day (${PRESET_KELVIN.day} K)`,
  coolDay: `Cool day (${PRESET_KELVIN.coolDay} K)`,
  moon: `Moon (${PRESET_KELVIN.moon} K, bluish)`,
  custom: 'Custom',
};

export const LIGHT_PRESET_LIST = Object.entries(LIGHT_PRESET_LABEL) as [LightPreset, string][];

/**
 * Where the light itself sits for a ceiling-mounted kind: this many mm below the ceiling section
 * above it. A pendant hangs on a cord; the others sit close to the ceiling.
 */
export const CEILING_DROP = { ceiling: 50, pendant: 600, spot: 30, strip: 30 } as const;
/**
 * How far below the ceiling the anchor goes when "Snap to ceiling" is used. Ceiling kinds use
 * their own drop. A floor or table lamp is lifted so its light (`LIGHT_LIFT`) and the top of its
 * shade sit just under the ceiling. A wall lamp is not snapped.
 */
export const SNAP_CEILING_DROP: Record<Exclude<LightKind, 'wall'>, number> = {
  ceiling: CEILING_DROP.ceiling,
  pendant: CEILING_DROP.pendant,
  spot: CEILING_DROP.spot,
  strip: CEILING_DROP.strip,
  floor: 1500 + 150,
  table: 400 + 100,
};
/** Height of a wall lamp above the floor, mm. */
export const WALL_LAMP_HEIGHT = 1700;
/** How far a wall lamp stands out from the wall face, mm (its centre is half of this). */
export const WALL_LAMP_DEPTH = 120;
/** How close to a wall face a wall lamp must be placed to snap to it, mm. */
export const WALL_SNAP_MM = 800;
/** Height of the light above the anchor of a floor or table lamp, mm. */
export const LIGHT_LIFT: Record<LightKind, number> = {
  ceiling: 0,
  pendant: 0,
  wall: 0,
  spot: 0,
  strip: 0,
  floor: 1500,
  table: 400,
};
/** Length of a new LED strip, mm. */
export const STRIP_LENGTH = DEFAULT_STRIP_LENGTH;
export const STRIP_WIDTH = 40;

/** Half extents of the plan symbol and snap box of each kind, mm: [along local x, along local z]. */
export const LIGHT_HALF: Record<LightKind, [number, number]> = {
  ceiling: [150, 150],
  pendant: [150, 150],
  wall: [100, WALL_LAMP_DEPTH / 2],
  floor: [150, 150],
  table: [100, 100],
  spot: [70, 70],
  strip: [STRIP_LENGTH / 2, STRIP_WIDTH / 2],
};

/** Half extents of a lamp's plan symbol: a strip follows its own length. */
export const lightHalf = (kind: LightKind, length?: number): [number, number] =>
  kind === 'strip' && length !== undefined ? [length / 2, STRIP_WIDTH / 2] : LIGHT_HALF[kind];

/** The beam angle a new spot or pendant starts with, degrees: a pendant is wider. */
export const NEW_BEAM_ANGLE = { spot: 45, pendant: 90 } as const;
