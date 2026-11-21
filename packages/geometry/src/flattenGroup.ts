import type { AxisRule, PartShape, PartTemplate, Rot3, Vec3 } from '@rp/schema';
import type { Box3 } from './resize';

/** Extents of a shape along x, y and z, in mm. */
export function shapeExtent(shape: PartShape): Vec3 {
  switch (shape.kind) {
    case 'cylinder':
      return { x: shape.radius * 2, y: shape.height, z: shape.radius * 2 };
    case 'box':
    case 'lshape':
    case 'wedge':
    case 'mesh':
      return shape.size;
  }
}

/** Axis-aligned box of part templates in their own space (part rotation is ignored, as in `partBox`). */
export function templatesBox(parts: readonly Pick<PartTemplate, 'shape' | 'position'>[]): Box3 {
  const box: Box3 = {
    x: { min: Infinity, max: -Infinity },
    y: { min: Infinity, max: -Infinity },
    z: { min: Infinity, max: -Infinity },
  };
  for (const part of parts) {
    const e = shapeExtent(part.shape);
    for (const k of ['x', 'y', 'z'] as const) {
      box[k].min = Math.min(box[k].min, part.position[k] - e[k] / 2);
      box[k].max = Math.max(box[k].max, part.position[k] + e[k] / 2);
    }
  }
  return box;
}

/** One member of a group, as `flattenGroup` reads it. */
export interface FlattenMember {
  name: string;
  /** Bottom centre of the member in plan mm (y is the elevation). */
  position: Vec3;
  /** Swivel `y`, tilt `x` and pivot `z`, in degrees. */
  rotation: Rot3;
  mirrorX?: boolean;
  parts: readonly PartTemplate[];
}

export type FlattenResult =
  | {
      ok: true;
      /** Parts in the new object's space: origin at the bottom centre of their footprint. */
      parts: PartTemplate[];
      /**
       * Where the new object's origin sits relative to the group position, so a copy placed at
       * `group.position + offset` covers exactly the group's members.
       */
      offset: Vec3;
    }
  | { ok: false; error: string };

/** Part templates are plain JSON data. */
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const ZERO: Rot3 = { x: 0, y: 0, z: 0 };
const isZero = (r: Rot3) => r.x === 0 && r.y === 0 && r.z === 0;

/** Quarter turns of a swivel, or null when it is not a whole number of quarter turns. */
function quarterTurns(deg: number): 0 | 1 | 2 | 3 | null {
  const q = deg / 90;
  const k = Math.round(q);
  if (Math.abs(q - k) > 1e-6) return null;
  return (((k % 4) + 4) % 4) as 0 | 1 | 2 | 3;
}

const flipRule = (r: AxisRule): AxisRule =>
  r.anchor === 'center' ? r : { mode: r.mode, anchor: r.anchor === 'min' ? 'max' : 'min' };

/** Shapes that look the same reflected across x = 0 and turned by any quarter turn about y. */
const SYMMETRIC: ReadonlySet<PartShape['kind']> = new Set(['box', 'cylinder']);

/**
 * Bakes the members of a group into one part list, in group-local space. Each member's parts are
 * mirrored (when the member is), turned by its swivel and moved by its offset from `centre`, the
 * way the 3D view composes them. Only transforms that part templates can hold exactly are
 * accepted: upright members (no tilt or pivot), swivels in quarter turns, and turned or mirrored
 * parts that are boxes or cylinders without a rotation of their own. Anything else is refused with
 * a message naming the member. The result is recentred so its origin is the bottom centre of its
 * footprint; `offset` says where that is.
 */
export function flattenGroup(members: readonly FlattenMember[], centre: Vec3): FlattenResult {
  const out: PartTemplate[] = [];
  const many = members.length > 1;
  for (const [index, m] of members.entries()) {
    if (m.rotation.x !== 0 || m.rotation.z !== 0)
      return {
        ok: false,
        error: `${m.name} leans (tilt or pivot), so the group cannot be saved as one item. Set its tilt and pivot to 0 first.`,
      };
    const k = quarterTurns(m.rotation.y);
    if (k === null)
      return {
        ok: false,
        error: `${m.name} is turned ${m.rotation.y} degrees. A group can be saved as one item only when its members are turned in steps of 90 degrees.`,
      };
    const mirror = !!m.mirrorX;
    const identity = k === 0 && !mirror;
    for (const part of m.parts) {
      if (!identity && !(SYMMETRIC.has(part.shape.kind) && isZero(part.rotation)))
        return {
          ok: false,
          error: `${m.name} is turned or mirrored, and its part ${part.name} (${part.shape.kind}) cannot be turned or mirrored exactly in one item. Only boxes and cylinders can.`,
        };
      // member-local, mirrored first (the mirror reflects the parts before the rotation)
      let px = mirror ? -part.position.x : part.position.x;
      let pz = part.position.z;
      let rx = mirror ? flipRule(part.resize.x) : part.resize.x;
      let rz = part.resize.z;
      for (let i = 0; i < k; i++) {
        // a quarter turn of the yaw sense: local +x goes to -z, +z goes to +x
        [px, pz] = [pz, -px];
        [rx, rz] = [rz, flipRule(rx)];
      }
      const shape: PartShape =
        k % 2 === 1 && part.shape.kind === 'box'
          ? {
              kind: 'box',
              size: { x: part.shape.size.z, y: part.shape.size.y, z: part.shape.size.x },
            }
          : clone(part.shape);
      const tpl: PartTemplate = {
        ...clone(part),
        name: many ? `${m.name}: ${part.name}` : part.name,
        shape,
        position: {
          x: px + m.position.x - centre.x,
          y: part.position.y + m.position.y - centre.y,
          z: pz + m.position.z - centre.z,
        },
        rotation: identity ? clone(part.rotation) : { ...ZERO },
        resize: { x: rx, y: clone(part.resize.y), z: rz },
      };
      // keep the members' split groups apart, so one member's doors do not share another's width
      if (part.splitGroup && many) tpl.splitGroup = `${index + 1}:${part.splitGroup}`;
      out.push(tpl);
    }
  }
  if (out.length === 0) return { ok: false, error: 'The group has no parts to save.' };
  const box = templatesBox(out);
  const offset: Vec3 = {
    x: Math.round((box.x.min + box.x.max) / 2),
    y: 0,
    z: Math.round((box.z.min + box.z.max) / 2),
  };
  for (const tpl of out) {
    tpl.position = {
      x: tpl.position.x - offset.x,
      y: tpl.position.y,
      z: tpl.position.z - offset.z,
    };
  }
  return { ok: true, parts: out, offset };
}
