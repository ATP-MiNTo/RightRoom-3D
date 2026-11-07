import {
  newId,
  type AxisRule,
  type Id,
  type Part,
  type PartShape,
  type PartTemplate,
  type SceneObject,
  type Vec3,
} from '@rp/schema';

export interface Blueprint {
  name: string;
  kind: SceneObject['kind'];
  parts: PartTemplate[];
}

export type PresetId =
  'box' | 'cylinder' | 'lshape' | 'panel' | 'wedge' | 'column' | 'beam' | 'cabinet' | 'shelf';

const stretch: AxisRule = { mode: 'stretch', anchor: 'min' };
const fixed = (anchor: AxisRule['anchor']): AxisRule => ({ mode: 'fixed', anchor });
const rot0 = { x: 0, y: 0, z: 0 };
const allStretch = { x: stretch, y: stretch, z: stretch };

const part = (
  name: string,
  shape: PartShape,
  position: Vec3,
  resize: Part['resize'] = allStretch,
  splitGroup?: string,
): PartTemplate => ({
  name,
  shape,
  position,
  rotation: rot0,
  resize,
  ...(splitGroup ? { splitGroup } : {}),
});

const box = (x: number, y: number, z: number): PartShape => ({ kind: 'box', size: { x, y, z } });

function leg(
  name: string,
  x: number,
  z: number,
  ax: AxisRule['anchor'],
  az: AxisRule['anchor'],
): PartTemplate {
  return part(
    name,
    box(50, 100, 50),
    { x, y: 50, z },
    { x: fixed(ax), y: fixed('min'), z: fixed(az) },
  );
}

/**
 * Cabinet, 800 x 600 x 720: carcass, two doors in a split group, four 50 mm legs and a top.
 * Part positions are centres, object-local, standing on y = 0.
 */
const cabinet: Blueprint = {
  name: 'Cabinet',
  kind: 'furniture',
  parts: [
    part(
      'Carcass',
      box(800, 600, 582),
      { x: 0, y: 400, z: -9 },
      { x: stretch, y: stretch, z: stretch },
    ),
    part(
      'Door left',
      box(394, 570, 18),
      { x: -199, y: 405, z: 291 },
      { x: stretch, y: stretch, z: fixed('max') },
      'doors',
    ),
    part(
      'Door right',
      box(394, 570, 18),
      { x: 199, y: 405, z: 291 },
      { x: stretch, y: stretch, z: fixed('max') },
      'doors',
    ),
    leg('Leg front-left', -375, 275, 'min', 'max'),
    leg('Leg front-right', 375, 275, 'max', 'max'),
    leg('Leg back-left', -375, -275, 'min', 'min'),
    leg('Leg back-right', 375, -275, 'max', 'min'),
    part(
      'Top',
      box(800, 20, 600),
      { x: 0, y: 710, z: 0 },
      { x: stretch, y: fixed('max'), z: stretch },
    ),
  ],
};

const shelf: Blueprint = {
  name: 'Shelf',
  kind: 'furniture',
  parts: [
    part(
      'Side left',
      box(20, 1800, 300),
      { x: -390, y: 900, z: 0 },
      { x: fixed('min'), y: stretch, z: stretch },
    ),
    part(
      'Side right',
      box(20, 1800, 300),
      { x: 390, y: 900, z: 0 },
      { x: fixed('max'), y: stretch, z: stretch },
    ),
    part(
      'Board 1',
      box(760, 20, 300),
      { x: 0, y: 10, z: 0 },
      { x: stretch, y: fixed('min'), z: stretch },
    ),
    part('Board 2', box(760, 20, 300), { x: 0, y: 600, z: 0 }, allStretch),
    part('Board 3', box(760, 20, 300), { x: 0, y: 1200, z: 0 }, allStretch),
    part(
      'Board 4',
      box(760, 20, 300),
      { x: 0, y: 1790, z: 0 },
      { x: stretch, y: fixed('max'), z: stretch },
    ),
  ],
};

export const BLUEPRINTS: Record<PresetId, Blueprint> = {
  box: {
    name: 'Box',
    kind: 'furniture',
    parts: [part('Box', box(600, 600, 600), { x: 0, y: 300, z: 0 })],
  },
  cylinder: {
    name: 'Cylinder',
    kind: 'furniture',
    parts: [
      part('Cylinder', { kind: 'cylinder', radius: 300, height: 600 }, { x: 0, y: 300, z: 0 }),
    ],
  },
  lshape: {
    name: 'L-shape',
    kind: 'furniture',
    parts: [
      part(
        'L-shape',
        { kind: 'lshape', size: { x: 1200, y: 400, z: 1200 }, cut: { x: 600, y: 600 } },
        { x: 0, y: 200, z: 0 },
      ),
    ],
  },
  panel: {
    name: 'Panel',
    kind: 'furniture',
    parts: [part('Panel', box(1000, 800, 20), { x: 0, y: 400, z: 0 })],
  },
  wedge: {
    name: 'Wedge',
    kind: 'furniture',
    parts: [
      part('Wedge', { kind: 'wedge', size: { x: 800, y: 400, z: 600 } }, { x: 0, y: 200, z: 0 }),
    ],
  },
  column: {
    name: 'Column',
    kind: 'column',
    parts: [part('Column', box(300, 2700, 300), { x: 0, y: 1350, z: 0 })],
  },
  beam: {
    name: 'Beam',
    kind: 'beam',
    parts: [part('Beam', box(200, 200, 3000), { x: 0, y: 100, z: 0 })],
  },
  cabinet,
  shelf,
};

export const PRESET_LABELS: Record<PresetId, string> = {
  box: 'Box',
  cylinder: 'Cylinder',
  lshape: 'L-shape',
  panel: 'Panel',
  wedge: 'Wedge',
  column: 'Column',
  beam: 'Beam',
  cabinet: 'Cabinet',
  shelf: 'Shelf',
};

export interface Placement {
  /** Both are left out for a point outside every room. */
  roomId?: Id;
  variantId?: Id;
  position: Vec3;
  rotationY?: number;
}

export function newObjectFrom(
  name: string,
  kind: SceneObject['kind'],
  templates: readonly PartTemplate[],
  at: Placement,
): { object: SceneObject; parts: Part[] } {
  const id = newId();
  const parts: Part[] = templates.map((t) => ({
    ...structuredClone(t),
    id: newId(),
    objectId: id,
  }));
  const object: SceneObject = {
    id,
    name,
    ...(at.roomId !== undefined ? { roomId: at.roomId } : {}),
    ...(at.variantId !== undefined ? { variantId: at.variantId } : {}),
    kind,
    position: at.position,
    rotation: { x: 0, y: at.rotationY ?? 0, z: 0 },
    partIds: parts.map((p) => p.id),
    includeInPlanExport: true,
    locked: false,
    hidden: false,
  };
  return { object, parts };
}

export function instantiatePreset(
  preset: PresetId,
  at: Placement,
): { object: SceneObject; parts: Part[] } {
  const bp = BLUEPRINTS[preset];
  return newObjectFrom(bp.name, bp.kind, bp.parts, at);
}
