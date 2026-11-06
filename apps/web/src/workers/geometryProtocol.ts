import type { FaceTrim, GraphWall, MeshData, OpeningIn, WallChunk } from '@rp/geometry';
import type { Id, Vec2 } from '@rp/schema';

/** The slice of the project the geometry code needs. Plain JSON, safe to structured-clone. */
export interface SceneSlice {
  nodes: Record<Id, Vec2>;
  walls: Record<Id, GraphWall>;
  faces: Record<Id, { left: FaceTrim; right: FaceTrim }>;
  /** Openings grouped by wall, only for the walls being rebuilt. */
  openings: Record<Id, OpeningIn[]>;
  sections: { id: Id; polygon: Vec2[]; height: number }[];
}

export interface BuildRequest {
  requestId: number;
  wallIds: Id[];
  /** Also rebuild floors, ceilings and bulkheads. */
  level: boolean;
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

export interface LevelMeshes {
  floors: MeshData;
  ceilings: MeshData;
  bulkheads: MeshData;
  report: CeilingReport;
}

export interface BuildResponse {
  requestId: number;
  walls: WallChunk[];
  level: LevelMeshes | null;
  errors: string[];
}
