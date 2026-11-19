import { z } from 'zod';
import {
  hasBeamAngle,
  hasTilt,
  MAX_BEAM_ANGLE,
  MAX_KELVIN,
  MAX_LUMENS,
  MAX_STRIP_LENGTH,
  MAX_TILT,
  MIN_BEAM_ANGLE,
  MIN_KELVIN,
  MIN_LUMENS,
  MIN_STRIP_LENGTH,
  MIN_TILT,
} from './lights';
import { migrateProject } from './migrate';
import type { HistoryEntry, LibraryItem, Material, Project } from './types';

const id = z.string().min(1);
const mm = z.number().int();
const vec2 = z.object({ x: mm, y: mm });
const vec3 = z.object({ x: mm, y: mm, z: mm });
const rot3 = z.object({ x: z.number(), y: z.number(), z: z.number() });
/** Object rotation: swivel (y) turns about the vertical, tilt (x) and pivot (z) lean up to a quarter turn. */
const leanDeg = z.number().min(-90).max(90);
const objectRot3 = z.object({ x: leanDeg, y: z.number(), z: leanDeg });
const size = z.object({ w: mm, d: mm, h: mm });
const trim = z.object({ height: mm.min(1), depth: mm.min(1) });
const wallFace = z.object({ skirting: trim.optional(), crown: trim.optional() });

export const levelSchema = z.object({ id, name: z.string(), elevation: mm });
export const nodeSchema = z.object({ id, levelId: id, pos: vec2 });
export const wallSchema = z.object({
  id,
  levelId: id,
  startNodeId: id,
  endNodeId: id,
  thickness: mm.min(20).refine((t) => t % 2 === 0, 'thickness must be an even number of mm'),
  faces: z.object({ left: wallFace, right: wallFace }),
  grow: z.enum(['both', 'left', 'right']).optional(),
});
export const roomSchema = z.object({
  id,
  levelId: id,
  name: z.string(),
  wallIds: z.array(id),
  variantIds: z.array(id),
  activeVariantId: id,
});
export const variantSchema = z.object({
  id,
  roomId: id,
  name: z.string(),
  floorMaterialId: id.optional(),
  faceMaterials: z.record(z.string(), id),
});
export const openingSchema = z.object({
  id,
  wallId: id,
  kind: z.enum([
    'swingDoor',
    'slidingDoor',
    'doubleDoor',
    'fixedWindow',
    'casementWindow',
    'slidingWindow',
  ]),
  offset: mm,
  width: mm.positive(),
  height: mm.positive(),
  sill: mm.nonnegative(),
  frame: z.object({ depth: mm, width: mm }),
  hinge: z.enum(['left', 'right']).optional(),
  swing: z.enum(['in', 'out']).optional(),
  activeLeaf: z.enum(['left', 'right']).optional(),
  leafSplit: z.number().int().min(50).max(80).optional(),
  panels: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  fixedPanel: z.enum(['left', 'right', 'none']).optional(),
  opacity: z.number().int().min(0).max(100).optional(),
});
export const ceilingSchema = z.object({
  id,
  levelId: id,
  polygon: z.array(vec2).min(3),
  shape: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('flat'), height: mm.positive() }),
    z.object({ kind: z.literal('plane'), points: z.tuple([vec3, vec3, vec3]) }),
  ]),
  materialId: id.optional(),
});
const axisRule = z.object({
  mode: z.enum(['stretch', 'fixed']),
  anchor: z.enum(['min', 'center', 'max']),
});
export const partSchema = z.object({
  id,
  objectId: id,
  name: z.string(),
  shape: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('box'), size: vec3 }),
    z.object({ kind: z.literal('cylinder'), radius: mm, height: mm }),
    z.object({ kind: z.literal('lshape'), size: vec3, cut: vec2 }),
    z.object({ kind: z.literal('wedge'), size: vec3 }),
    z.object({ kind: z.literal('mesh'), assetId: id, size: vec3 }),
  ]),
  position: vec3,
  rotation: rot3,
  materialId: id.optional(),
  resize: z.object({ x: axisRule, y: axisRule, z: axisRule }),
  splitGroup: z.string().optional(),
});
export const objectSchema = z.object({
  id,
  name: z.string(),
  roomId: id.optional(),
  variantId: id.optional(),
  kind: z.enum(['furniture', 'column', 'beam', 'platform']),
  position: vec3,
  rotation: objectRot3,
  partIds: z.array(id),
  groupId: id.optional(),
  childObjectIds: z.array(id).optional(),
  mirrorX: z.boolean().optional(),
  libraryItemId: id.optional(),
  linkMode: z.enum(['linked', 'detached']).optional(),
  clearance: z.object({ front: mm, back: mm, left: mm, right: mm }).optional(),
  includeInPlanExport: z.boolean(),
  locked: z.boolean(),
  hidden: z.boolean(),
});
export const lightSchema = z
  .object({
    id,
    variantId: id.optional(),
    kind: z.enum(['ceiling', 'pendant', 'wall', 'floor', 'table', 'spot', 'strip']),
    roomId: id.optional(),
    position: vec3,
    yaw: z.number().gte(0).lt(360).optional(),
    on: z.boolean(),
    lumens: z.number().int().min(MIN_LUMENS).max(MAX_LUMENS),
    preset: z.enum(['warm', 'day', 'coolDay', 'moon', 'custom']),
    kelvin: z.number().min(MIN_KELVIN).max(MAX_KELVIN),
    beamAngle: z.number().min(MIN_BEAM_ANGLE).max(MAX_BEAM_ANGLE).optional(),
    tilt: z.number().min(MIN_TILT).max(MAX_TILT).optional(),
    length: z.number().int().min(MIN_STRIP_LENGTH).max(MAX_STRIP_LENGTH).optional(),
  })
  .refine((l) => l.beamAngle === undefined || hasBeamAngle(l.kind), {
    message: 'only a spot or a pendant has a beam angle',
    path: ['beamAngle'],
  })
  .refine((l) => l.tilt === undefined || hasTilt(l.kind), {
    message: 'only a spot has a tilt',
    path: ['tilt'],
  })
  .refine((l) => l.length === undefined || l.kind === 'strip', {
    message: 'only an LED strip has a length',
    path: ['length'],
  });

const siteSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  northDeg: z.number().min(0).max(360),
  dateTime: z.iso.datetime(),
});

export const projectSchema = z.object({
  schemaVersion: z.literal(2),
  id,
  name: z.string(),
  units: z.literal('metric'),
  site: siteSchema,
  levels: z.record(z.string(), levelSchema),
  nodes: z.record(z.string(), nodeSchema),
  walls: z.record(z.string(), wallSchema),
  rooms: z.record(z.string(), roomSchema),
  openings: z.record(z.string(), openingSchema),
  ceilings: z.record(z.string(), ceilingSchema),
  variants: z.record(z.string(), variantSchema),
  objects: z.record(z.string(), objectSchema),
  parts: z.record(z.string(), partSchema),
  lights: z.record(z.string(), lightSchema),
  environment: z.object({
    mood: z.enum(['day', 'evening', 'night']),
    envLight: z.boolean().optional(),
  }),
});

const makerBase = {
  id,
  position: vec3,
  rotation: rot3,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'color must be #rrggbb'),
  operation: z.enum(['add', 'subtract']),
};
const posMm = mm.min(1);
export const MAKER_MAX_SHAPES = 100;
export const makerShapeSchema = z.discriminatedUnion('kind', [
  z.object({
    ...makerBase,
    kind: z.literal('box'),
    size: z.object({ x: posMm, y: posMm, z: posMm }),
  }),
  z.object({ ...makerBase, kind: z.literal('cylinder'), radius: posMm, height: posMm }),
  z.object({ ...makerBase, kind: z.literal('sphere'), radius: posMm }),
]);
export const makerSourceSchema = z.object({
  version: z.literal(1),
  shapes: z.array(makerShapeSchema).min(1).max(MAKER_MAX_SHAPES),
});

export const libraryItemSchema = z.object({
  id,
  name: z.string(),
  category: z.string(),
  tags: z.array(z.string()),
  createdAt: z.string(),
  dims: size,
  parts: z.array(partSchema.omit({ id: true, objectId: true })),
  mirrorX: z.boolean().optional(),
  thumbnailAssetId: id.optional(),
  maker: makerSourceSchema.optional(),
});

const unit = z.number().min(0).max(1);
const imagePoint = z.object({ x: unit, y: unit });
const gain = z.number().positive().max(16);
export const calibrationSettingsSchema = z.object({
  perspective: z.object({
    corners: z.tuple([imagePoint, imagePoint, imagePoint, imagePoint]),
  }),
  scale: z.object({
    line: z.object({ a: imagePoint, b: imagePoint, length: mm.positive() }).optional(),
  }),
  neutralLight: z.object({
    picked: imagePoint.optional(),
    gain: z.object({ r: gain, g: gain, b: gain }),
    exposure: z.number().positive().max(16),
  }),
  evenOut: unit,
  hue: z.number().min(-180).max(180),
  saturation: z.number().min(-1).max(1),
  seamless: z.object({ on: z.boolean(), blendWidth: z.number().min(0).max(0.5) }),
  relief: unit,
});
export const materialSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('color'), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/) }),
  z.object({
    kind: z.literal('photo'),
    originalAssetId: id,
    albedoAssetId: id,
    normalAssetId: id.optional(),
    realSize: z.object({ w: mm.positive(), h: mm.positive() }),
    tiling: z.enum(['repeat', 'mirror', 'stretch']),
    calibration: calibrationSettingsSchema,
  }),
]);
export const materialSchema = z.object({
  id,
  name: z.string(),
  source: materialSourceSchema,
  roughness: unit,
});

const patchSchema = z.object({
  op: z.enum(['add', 'remove', 'replace']),
  path: z.array(z.union([z.string(), z.number()])),
  value: z.unknown().optional(),
});
export const historyEntrySchema = z.object({
  projectId: id,
  seq: z.number().int().nonnegative(),
  at: z.string(),
  label: z.string(),
  targetKind: z.enum([
    'object',
    'part',
    'wall',
    'opening',
    'ceiling',
    'room',
    'node',
    'light',
    'project',
  ]),
  targetId: id.nullable(),
  targetName: z.string().optional(),
  field: z.string().nullable(),
  lengthMode: z.literal('centre').optional(),
  before: z.unknown(),
  after: z.unknown(),
  patches: z.array(patchSchema),
  inverse: z.array(patchSchema),
});

function describeIssues(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
}

export class SchemaValidationError extends Error {
  constructor(what: string, error: z.ZodError) {
    super(`Invalid ${what}:\n${describeIssues(error)}`);
    this.name = 'SchemaValidationError';
  }
}

/** Migrates, then validates. Throws with the path of every failing field. */
export function parseProject(raw: unknown): Project {
  const result = projectSchema.safeParse(migrateProject(raw));
  if (!result.success) throw new SchemaValidationError('project', result.error);
  return result.data;
}

export function parseLibraryItem(raw: unknown): LibraryItem {
  const result = libraryItemSchema.safeParse(raw);
  if (!result.success) throw new SchemaValidationError('library item', result.error);
  return result.data;
}

export function parseMaterial(raw: unknown): Material {
  const result = materialSchema.safeParse(raw);
  if (!result.success) throw new SchemaValidationError('material', result.error);
  return result.data;
}

export function parseHistoryEntry(raw: unknown): HistoryEntry {
  const result = historyEntrySchema.safeParse(raw);
  if (!result.success) throw new SchemaValidationError('history entry', result.error);
  return result.data;
}
