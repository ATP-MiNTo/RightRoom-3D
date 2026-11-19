import {
  bulkheadMesh,
  bulkheads,
  buildWallChunk,
  coverageGaps,
  detectRooms,
  innerRoom,
  mergeMesh,
  NO_MATERIAL,
  overlapArea,
  polygonMesh,
  roomSidesByWall,
  SWING_FLOOR_Y,
  swingSectors,
  topologyOf,
  totalArea,
  wallFootprint,
  type GraphIn,
  type MeshData,
  type WallChunk,
} from '@rp/geometry';
import { orthoIntersectionArea } from '@rp/geometry';
import type {
  BuildRequest,
  BuildResponse,
  CeilingReport,
  LevelMeshes,
  MaterialMeshes,
} from './geometryProtocol';

/** Merges meshes into one per material key, so draw calls follow the materials used. */
export function groupByMaterial<T>(
  items: readonly T[],
  keyOf: (item: T) => string | undefined,
  meshOf: (item: T) => MeshData,
): MaterialMeshes {
  const groups = new Map<string, MeshData[]>();
  for (const item of items) {
    const key = keyOf(item) ?? NO_MATERIAL;
    const list = groups.get(key);
    if (list) list.push(meshOf(item));
    else groups.set(key, [meshOf(item)]);
  }
  return Object.fromEntries([...groups].map(([key, list]) => [key, mergeMesh(list)]));
}

function buildSwings(g: GraphIn, req: BuildRequest): MeshData {
  return mergeMesh(
    swingSectors(g, req.scene.swings).map((p) => polygonMesh(p, SWING_FLOOR_Y, 'up')),
  );
}

function buildLevel(g: GraphIn, req: BuildRequest): LevelMeshes {
  const rooms = detectRooms(g);
  const roomPolys = rooms.map((r) => innerRoom(g, r).polygon);
  const floorMaterials = req.scene.floorMaterials ?? {};
  const topo = topologyOf(g);
  const footprints = Object.keys(g.walls).map((id) => wallFootprint(g, topo, id));
  const sections = req.scene.sections;
  const bs = bulkheads(sections, footprints);
  const sectionPolys = sections.map((s) => s.polygon);
  const gaps = coverageGaps(roomPolys, sectionPolys);
  let overlaps = 0;
  for (let i = 0; i < sectionPolys.length; i++) {
    for (let j = i + 1; j < sectionPolys.length; j++) {
      if (orthoIntersectionArea(sectionPolys[i]!, sectionPolys[j]!) > 0) overlaps++;
    }
  }
  const report: CeilingReport = {
    bulkheadCount: bs.length,
    bulkheadLength: bs.reduce((s, b) => s + Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y), 0),
    gapArea: totalArea(gaps),
    overlapArea: overlapArea(sectionPolys),
    gapCount: gaps.length,
    overlapCount: overlaps,
  };
  return {
    floors: groupByMaterial(
      rooms.map((r, i) => ({ key: floorMaterials[r.key], poly: roomPolys[i]! })),
      (r) => r.key,
      (r) => polygonMesh(r.poly, 0, 'up'),
    ),
    ceilings: groupByMaterial(
      sections,
      (s) => s.materialId,
      (s) => polygonMesh(s.polygon, s.height, 'down'),
    ),
    bulkheads: mergeMesh(bs.map(bulkheadMesh)),
    report,
  };
}

/** Pure scene build used by the worker and, where Workers are missing, on the main thread. */
export function buildScene(req: BuildRequest): BuildResponse {
  const g: GraphIn = { nodes: req.scene.nodes, walls: req.scene.walls };
  const errors: string[] = [];
  const walls: WallChunk[] = [];
  let level: LevelMeshes | null = null;
  let swings: MeshData | null = null;
  try {
    if (req.wallIds.length > 0) {
      const topo = topologyOf(g);
      const sides = roomSidesByWall(g, detectRooms(g));
      for (const id of req.wallIds) {
        if (!g.walls[id]) continue;
        try {
          walls.push(
            buildWallChunk(g, topo, id, {
              openings: req.scene.openings[id] ?? [],
              sections: req.scene.sections.map((s) => ({ polygon: s.polygon, height: s.height })),
              roomSides: sides.get(id) ?? { left: false, right: false },
              faces: req.scene.faces[id] ?? { left: {}, right: {} },
              materials: req.scene.faceMaterials?.[id] ?? {},
            }),
          );
        } catch (e) {
          errors.push(`wall ${id}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
    if (req.level) level = buildLevel(g, req);
    if (req.level || req.swings) swings = buildSwings(g, req);
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  return { requestId: req.requestId, walls, level, swings, errors };
}

export const transferablesOf = (res: BuildResponse): ArrayBuffer[] => {
  const meshes: MeshData[] = [];
  for (const c of res.walls)
    meshes.push(...Object.values(c.wall), ...Object.values(c.glass), c.trim, c.hardware);
  if (res.level) {
    meshes.push(...Object.values(res.level.floors), ...Object.values(res.level.ceilings));
    meshes.push(res.level.bulkheads);
  }
  if (res.swings) meshes.push(res.swings);
  return meshes.flatMap(
    (m) => [m.positions.buffer, m.normals.buffer, m.uvs.buffer, m.indices.buffer] as ArrayBuffer[],
  );
};
