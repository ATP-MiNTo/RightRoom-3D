import { mergeMesh, type GlassPane, type MeshData, type WallChunk } from '@rp/geometry';
import type { Id } from '@rp/schema';
import { BufferAttribute, BufferGeometry } from 'three';
import type { BuildResponse, CeilingReport, LevelMeshes } from '../workers/geometryProtocol';

export type WallKind = 'trim' | 'hardware';

export const toGeometry = (m: MeshData): BufferGeometry => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new BufferAttribute(m.normals, 3));
  g.setAttribute('uv', new BufferAttribute(m.uvs, 2));
  g.setIndex(new BufferAttribute(m.indices, 1));
  return g;
};

/**
 * Wall chunks by wall id plus the latest level meshes. Merging into one mesh per material
 * happens lazily, once per update, not per wall.
 */
export class MeshCache {
  private walls = new Map<Id, WallChunk>();
  private mergedCache = new Map<WallKind, MeshData>();
  private mergedWallCache: Record<string, MeshData> | null = null;
  private mergedGlassCache: Record<string, MeshData> | null = null;
  private panesCache: GlassPane[] | null = null;
  level: LevelMeshes | null = null;
  swings: MeshData | null = null;
  version = 0;
  report: CeilingReport | null = null;

  apply(res: BuildResponse, removed: Iterable<Id>): void {
    for (const id of removed) this.walls.delete(id);
    for (const chunk of res.walls) this.walls.set(chunk.wallId, chunk);
    if (res.level) {
      this.level = res.level;
      this.report = res.level.report;
    }
    if (res.swings) this.swings = res.swings;
    this.mergedCache.clear();
    this.mergedWallCache = null;
    this.mergedGlassCache = null;
    this.panesCache = null;
    this.version++;
  }

  reset(): void {
    this.walls.clear();
    this.mergedCache.clear();
    this.mergedWallCache = null;
    this.mergedGlassCache = null;
    this.panesCache = null;
    this.level = null;
    this.swings = null;
    this.report = null;
    this.version++;
  }

  merged(kind: WallKind): MeshData {
    let m = this.mergedCache.get(kind);
    if (!m) {
      m = mergeMesh([...this.walls.values()].map((c) => c[kind]));
      this.mergedCache.set(kind, m);
    }
    return m;
  }

  /** The wall surface merged into one mesh per material id (`NO_MATERIAL` for unassigned). */
  mergedWalls(): Record<string, MeshData> {
    this.mergedWallCache ??= this.mergeGroups((c) => c.wall);
    return this.mergedWallCache;
  }

  /** The window panes merged into one mesh per opacity bucket (the percent as a string). */
  mergedGlass(): Record<string, MeshData> {
    this.mergedGlassCache ??= this.mergeGroups((c) => c.glass);
    return this.mergedGlassCache;
  }

  /** Every window pane of the level as its box and opacity bucket. */
  panes(): GlassPane[] {
    this.panesCache ??= [...this.walls.values()].flatMap((c) => c.panes);
    return this.panesCache;
  }

  private mergeGroups(pick: (c: WallChunk) => Record<string, MeshData>): Record<string, MeshData> {
    const groups = new Map<string, MeshData[]>();
    for (const chunk of this.walls.values()) {
      for (const [key, mesh] of Object.entries(pick(chunk))) {
        const list = groups.get(key);
        if (list) list.push(mesh);
        else groups.set(key, [mesh]);
      }
    }
    return Object.fromEntries([...groups].map(([key, list]) => [key, mergeMesh(list)]));
  }

  get wallCount(): number {
    return this.walls.size;
  }
}

export const meshCache = new MeshCache();
