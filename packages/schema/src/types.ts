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
  /** Degrees about the vertical, like an object's swivel: which way a wall lamp faces, and a strip's run. */
  yaw?: number;
  on: boolean;
  /** 0 (dark) to 1 (full). */
  brightness: number;
  preset: LightPreset;
  /** 1800 to 10000. For a named preset it is that preset's temperature. */
  kelvin: number;
  /** Degrees, from 10 to 120. Only on a spot or a pendant. */
  beamAngle?: number;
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
  schemaVersion: 1;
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
  environment: { mood: 'day' | 'evening' | 'night' };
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
  before: unknown;
  after: unknown;
  patches: Patch[];
  inverse: Patch[];
}
