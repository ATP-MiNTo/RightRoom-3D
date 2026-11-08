import type { FaceTrim, GraphWall, MeshData, OpeningIn, SwingIn, WallChunk } from '@rp/geometry';
import type { Id, Vec2 } from '@rp/schema';

/** The slice of the project the geometry code needs. Plain JSON, safe to structured-clone. */
export interface SceneSlice {
  nodes: Record<Id, Vec2>;
  walls: Record<Id, GraphWall>;
  faces: Record<Id, { left: FaceTrim; right: FaceTrim }>;
  /** Openings grouped by wall, only for the walls being rebuilt. */
  openings: Record<Id, OpeningIn[]>;
  sections: { id: Id; polygon: Vec2[]; height: number; materialId?: Id }[];
  /**
   * Material ids on wall faces, only for the walls being rebuilt. A face with no entry has none.
   */
  faceMaterials?: Record<Id, { left?: Id; right?: Id }>;
  /**
   * Floor material ids by room key (the room's sorted wall ids joined by `|`, the same key
   * `detectRooms` gives). A room with no entry has none.
   */
  floorMaterials?: Record<string, Id>;
  /** Every swing door and double door in the level, for the floor swing sectors. */
  swings: SwingIn[];
}

export interface BuildRequest {
  requestId: number;
  wallIds: Id[];
  /** Also rebuild floors, ceilings and bulkheads. */
  level: boolean;
  /** Rebuild the door swing sectors (implied by `level`). */
  swings: boolean;
  scene: SceneSlice;
}

export interface CeilingReport {
  bulkheadCount: number;
  bulkheadLength: number;
  /** mm squared of room area no section covers / of section area covered twice. */
  gapArea: number;
  overlapArea: number;
  gapCount: number;
  overlapCount: number;
}

/** Meshes grouped by material id; `NO_MATERIAL` ('none') holds the unassigned surfaces. */
export type MaterialMeshes = Record<string, MeshData>;

export interface LevelMeshes {
  floors: MaterialMeshes;
  ceilings: MaterialMeshes;
  bulkheads: MeshData;
  report: CeilingReport;
}

export interface BuildResponse {
  requestId: number;
  walls: WallChunk[];
  level: LevelMeshes | null;
  /** Quarter-circle floor sectors where doors swing; null when not rebuilt. */
  swings: MeshData | null;
  errors: string[];
}
