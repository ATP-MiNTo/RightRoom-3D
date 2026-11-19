import type { Patch } from 'immer';
import type { Mm } from '@rp/units';

export type { Mm };
export type Id = string;

/** Plan space: millimetres, y points down. Maps to three world as (x, 0, y). */
export type Vec2 = { x: Mm; y: Mm };
/** Object space: y is height. */
export type Vec3 = { x: Mm; y: Mm; z: Mm };
/**
 * Degrees. For an object: y is the swivel in [0, 360), x the tilt (front to back) and z the pivot
 * (side to side), both in [-90, 90]. Parts use all three freely.
 */
export type Rot3 = { x: number; y: number; z: number };
/** w along x, d along z, h along y. */
export type Size = { w: Mm; d: Mm; h: Mm };

export interface Level {
  id: Id;
  name: string;
  elevation: Mm;
}
export interface WallNode {
  id: Id;
  levelId: Id;
  pos: Vec2;
}
export interface WallFace {
  skirting?: { height: Mm; depth: Mm };
  crown?: { height: Mm; depth: Mm };
}
/**
 * The face that moves outward when a wall's thickness changes; the opposite face stays put.
 * "both" keeps the centre line.
 */
export type GrowSide = 'both' | 'left' | 'right';
export interface Wall {
  id: Id;
  levelId: Id;
  startNodeId: Id;
  endNodeId: Id;
  /** Even integer so the half thickness stays whole. */
  thickness: Mm;
  /** Relative to start -> end; "left" of direction d is (d.y, -d.x) in plan space. */
  faces: { left: WallFace; right: WallFace };
  /**
   * Where extra thickness goes. Absent means the automatic default (see `growSideOf` in the
   * geometry package). Only stored when the user picks a side.
   */
  grow?: GrowSide;
}
export interface Room {
  id: Id;
  levelId: Id;
  name: string;
  wallIds: Id[];
  variantIds: Id[];
  activeVariantId: Id;
}
export interface RoomVariant {
  id: Id;
  roomId: Id;
  name: string;
  floorMaterialId?: Id;
  faceMaterials: Record<string, Id>;
}
export type OpeningKind =
  'swingDoor' | 'slidingDoor' | 'doubleDoor' | 'fixedWindow' | 'casementWindow' | 'slidingWindow';
export interface Opening {
  id: Id;
  wallId: Id;
  kind: OpeningKind;
  offset: Mm;
  width: Mm;
  height: Mm;
  sill: Mm;
  frame: { depth: Mm; width: Mm };
  hinge?: 'left' | 'right';
  swing?: 'in' | 'out';
  /** Double doors: the leaf that opens first. */
  activeLeaf?: 'left' | 'right';
  /** Double doors: the active leaf's share of the width, an integer percent from 50 to 80. */
  leafSplit?: number;
  /** Sliding doors and windows: how many panels there are. */
  panels?: 2 | 3 | 4;
  /** Sliding doors and windows: which end panel stays put, if any. */
  fixedPanel?: 'left' | 'right' | 'none';
  /** Windows: how opaque the glass is, an integer percent from 0 (clear) to 100 (solid). */
  opacity?: number;
}
export type CeilingShape =
  { kind: 'flat'; height: Mm } | { kind: 'plane'; points: [Vec3, Vec3, Vec3] };
export interface CeilingSection {
  id: Id;
  levelId: Id;
  polygon: Vec2[];
  shape: CeilingShape;
  materialId?: Id;
}
export interface SceneObject {
  id: Id;
  name: string;
  /** Absent when the object stands outside every room. */
  roomId?: Id;
  /** The variant of `roomId`; absent together with it. */
  variantId?: Id;
  kind: 'furniture' | 'column' | 'beam' | 'platform';
  /** Bottom centre of the footprint; y = 0 is the floor. */
  position: Vec3;
  rotation: Rot3;
  partIds: Id[];
  groupId?: Id;
  childObjectIds?: Id[];
  mirrorX?: boolean;
  libraryItemId?: Id;
  linkMode?: 'linked' | 'detached';
  clearance?: { front: Mm; back: Mm; left: Mm; right: Mm };
  includeInPlanExport: boolean;
  locked: boolean;
  hidden: boolean;
}
export type PartShape =
  | { kind: 'box'; size: Vec3 }
  | { kind: 'cylinder'; radius: Mm; height: Mm }
  | { kind: 'lshape'; size: Vec3; cut: Vec2 }
  | { kind: 'wedge'; size: Vec3 }
  | { kind: 'mesh'; assetId: Id; size: Vec3 };
export type AxisRule = { mode: 'stretch' | 'fixed'; anchor: 'min' | 'center' | 'max' };
/** A part as stored in the library: no ids, positions relative to the object origin. */
export type PartTemplate = Omit<Part, 'id' | 'objectId'>;
export interface Part {
  id: Id;
  objectId: Id;
  name: string;
  shape: PartShape;
  /** Part centre in object-local coordinates. */
  position: Vec3;
  rotation: Rot3;
  materialId?: Id;
  resize: { x: AxisRule; y: AxisRule; z: AxisRule };
  splitGroup?: string;
}
export type LightKind = 'ceiling' | 'pendant' | 'wall' | 'floor' | 'table' | 'spot' | 'strip';
export type LightPreset = 'warm' | 'day' | 'coolDay' | 'moon' | 'custom';
/**
 * A lamp. Window sources (sun and moon through an opening) are not stored: the sun and moon are
 * project-level lights derived from `Project.site`.
 */
export interface LightSource {
  id: Id;
  /** The variant of `roomId`; absent together with it. */
  variantId?: Id;
  kind: LightKind;
  /** Absent when the lamp stands outside every room. */
  roomId?: Id;
  /** x and z are the plan point; y is the height above the floor in mm. */
  position: Vec3;
  /** Degrees about the vertical, like an object's swivel: which way a wall lamp faces, a strip's run and the direction a spot tilts towards. */
  yaw?: number;
  on: boolean;
  /** Luminous output in whole lumens, 50 to 20000. For a strip it is the total over its length. */
  lumens: number;
  preset: LightPreset;
  /** 1800 to 10000. For a named preset it is that preset's temperature. */
  kelvin: number;
  /** Degrees, from 10 to 120. Only on a spot or a pendant. */
  beamAngle?: number;
  /** Spot only: degrees from straight down towards the lamp's front, 0 to 80. Missing means 0. */
  tilt?: number;
  /** Strip only: length in mm, 100 to 10000. Missing means 1000. */
  length?: number;
}
export interface Asset {
  id: Id;
  mime: string;
  bytes: number;
  hash: string;
}
export type MakerKind = 'box' | 'cylinder' | 'sphere';
interface MakerShapeBase {
  id: Id;
  /** Centre of the shape in maker space (mm, y up, the floor is y = 0). */
  position: Vec3;
  rotation: Rot3;
  /** `#rrggbb`. Faces a subtract shape cuts take its colour. */
  color: string;
  /** Applied in list order: a subtract shape cuts from everything above it. */
  operation: 'add' | 'subtract';
}
/** One primitive of the 3D maker. A cylinder stands along y; a sphere has one radius. */
export type MakerShape = MakerShapeBase &
  (
    | { kind: 'box'; size: Vec3 }
    | { kind: 'cylinder'; radius: Mm; height: Mm }
    | { kind: 'sphere'; radius: Mm }
  );
/** The editable source of a library item made in the 3D maker. */
export interface MakerSource {
  version: 1;
  shapes: MakerShape[];
}
export interface LibraryItem {
  id: Id;
  name: string;
  category: string;
  tags: string[];
  createdAt: string;
  dims: Size;
  parts: PartTemplate[];
  /** Copies are placed reflected across the object's local x = 0 plane. */
  mirrorX?: boolean;
  thumbnailAssetId?: Id;
  /** Present on items made in the 3D maker; `parts` is then one baked mesh part. */
  maker?: MakerSource;
}

export interface Project {
  schemaVersion: 2;
  id: Id;
  name: string;
  units: 'metric';
  site: { lat: number; lng: number; northDeg: number; dateTime: string };
  levels: Record<Id, Level>;
  nodes: Record<Id, WallNode>;
  walls: Record<Id, Wall>;
  rooms: Record<Id, Room>;
  openings: Record<Id, Opening>;
  ceilings: Record<Id, CeilingSection>;
  variants: Record<Id, RoomVariant>;
  objects: Record<Id, SceneObject>;
  parts: Record<Id, Part>;
  lights: Record<Id, LightSource>;
  environment: {
    mood: 'day' | 'evening' | 'night';
    /**
     * Realistic environment light: only the sun, the moon and the sky light that enters through
     * exterior windows light a room. Absent means off (a fixed, readable baseline light).
     */
    envLight?: boolean;
  };
}

export type HistoryTargetKind =
  'object' | 'part' | 'wall' | 'opening' | 'ceiling' | 'room' | 'node' | 'light' | 'project';

export interface HistoryEntry {
  projectId: Id;
  seq: number;
  at: string;
  label: string;
  targetKind: HistoryTargetKind;
  targetId: Id | null;
  /** The target's name when the entry was recorded; absent on older entries. */
  targetName?: string;
  field: string | null;
  /**
   * Set to 'centre' when a wall `length` was recorded as a centre-line length; absent means the
   * room-side length (and on older entries).
   */
  lengthMode?: 'centre';
  before: unknown;
  after: unknown;
  patches: Patch[];
  inverse: Patch[];
}

/** A point in image-normalised coordinates: x and y in 0..1 across the original photo, y down. */
export type ImagePoint = { x: number; y: number };

/**
 * Every slider and pick of the calibration popup, so reopening it re-runs the pipeline from the
 * original photo. Roughness lives on the Material, not here.
 */
export interface CalibrationSettings {
  /** Four corners dragged onto the material, clockwise from top-left; the photo is flattened to them. */
  perspective: { corners: [ImagePoint, ImagePoint, ImagePoint, ImagePoint] };
  /** Optional line drawn over a known length; the authoritative size is the material's `realSize`. */
  scale: { line?: { a: ImagePoint; b: ImagePoint; length: Mm } };
  /** Eyedropper pick on something white or grey in reality, the per-channel gain it gives, and exposure. */
  neutralLight: {
    picked?: ImagePoint;
    gain: { r: number; g: number; b: number };
    exposure: number;
  };
  /** Strength 0..1 of the large-scale brightness flattening; 0 is off. */
  evenOut: number;
  /** Hue shift in degrees, -180..180. */
  hue: number;
  /** Saturation adjustment, -1 (grey) .. 1 (double); 0 is unchanged. */
  saturation: number;
  /** Tile-edge blending; `blendWidth` is the fraction of the tile, 0..0.5. */
  seamless: { on: boolean; blendWidth: number };
  /** Normal-map strength 0..1 from the photo; 0 is off. */
  relief: number;
}

export type MaterialTiling = 'repeat' | 'mirror' | 'stretch';

export type MaterialSource =
  | { kind: 'color'; hex: string }
  | {
      kind: 'photo';
      originalAssetId: Id;
      albedoAssetId: Id;
      normalAssetId?: Id;
      realSize: { w: Mm; h: Mm };
      tiling: MaterialTiling;
      calibration: CalibrationSettings;
    };

/** A library-global surface material. Not part of Project, so it has no schemaVersion of its own. */
export interface Material {
  id: Id;
  name: string;
  source: MaterialSource;
  /** three.js convention: 0 glossy .. 1 matte. */
  roughness: number;
}
