import { mergeMesh, type MeshData, type WallChunk } from '@rp/geometry';
import type { Id } from '@rp/schema';
import { BufferAttribute, BufferGeometry } from 'three';
import type { BuildResponse, CeilingReport, LevelMeshes } from '../workers/geometryProtocol';

export type WallKind = 'wall' | 'trim' | 'glass';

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
    this.version++;
  }

  reset(): void {
    this.walls.clear();
    this.mergedCache.clear();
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

  get wallCount(): number {
    return this.walls.size;
  }
}

export const meshCache = new MeshCache();
