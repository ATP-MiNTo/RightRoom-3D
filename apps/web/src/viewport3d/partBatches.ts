import {
  BatchedMesh,
  Group,
  type BufferGeometry,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import type { Id } from '@rp/schema';
import { noRaycast } from './ghost';
import { partGeometries } from './partCache';

/**
 * A part drawn by a batch instead of by its own mesh. `proxy` is the part's own mesh: it stays
 * in the scene, hidden, so picking, measuring and the test hooks see every part where it is;
 * its world matrix places the instance. `geometry` is the part's shared exact geometry (from
 * `partGeometries`) and `material` the shared material of its look (from `partMaterials`).
 */
export interface BatchSource {
  proxy: Object3D;
  geometryKey: string;
  geometry: BufferGeometry;
  materialKey: string;
  material: MeshStandardMaterial;
}

interface Member {
  proxy: Object3D;
  geometryKey: string;
  geometry: BufferGeometry;
  /** -1 until the next flush gives it an instance. */
  instanceId: number;
}

interface BatchGeometry {
  id: number;
  geometry: BufferGeometry;
  instances: number;
}

interface Batch {
  key: string;
  /** The batch's own copy of the look, so the shared one is never compiled both ways. */
  material: MeshStandardMaterial;
  members: Map<Id, Member>;
  geometries: Map<string, BatchGeometry>;
  /** Instances to delete at the next flush. */
  removed: { instanceId: number; geometryKey: string }[];
  mesh: BatchedMesh | null;
  dirty: boolean;
}

/** The parts of BatchedMesh's bookkeeping that tell how much room is left. */
interface BatchedRoom {
  _maxVertexCount: number;
  _maxIndexCount: number;
  _nextVertexStart: number;
  _nextIndexStart: number;
  _instanceInfo: unknown[];
  _availableInstanceIds: number[];
}

const vertexCount = (g: BufferGeometry): number => g.getAttribute('position').count;
const indexCount = (g: BufferGeometry): number => g.getIndex()?.count ?? 0;
const pow2 = (n: number, min: number): number => {
  let c = min;
  while (c < n) c *= 2;
  return c;
};

/**
 * Draws every batched part with one `BatchedMesh` per look (shared material) and kind of
 * geometry (indexed or not, which three cannot mix in one batch). A BatchedMesh holds several
 * geometries and draws all its instances with one multi-draw call, culling each instance
 * against the camera and every shadow camera, so 300 objects cost a handful of draw calls per
 * pass. Membership and transforms are tracked per batch: a change updates only the batches it
 * touches, a moved part only rewrites matrices, and memory grows (by doubling) only when a
 * batch runs out of room.
 */
export class PartBatcher {
  readonly root = new Group();
  private readonly sources = new Map<Id, string>();
  private readonly batches = new Map<string, Batch>();
  private dirty = false;
  /** Called when something needs a flush; the 3D view asks for a frame. */
  onChange: () => void = () => undefined;

  constructor() {
    this.root.name = 'part-batches';
  }

  /** Draws part `id` through the batch for its look (replacing any earlier entry). */
  add(id: Id, src: BatchSource): void {
    const key = `${src.materialKey}#${src.geometry.getIndex() ? 'i' : 'n'}`;
    const oldKey = this.sources.get(id);
    const same = oldKey === key ? this.batches.get(key) : undefined;
    const old = same?.members.get(id);
    if (same && old && old.geometryKey === src.geometryKey) {
      // same batch and shape: only the proxy may be new
      old.proxy = src.proxy;
      this.mark(same);
      return;
    }
    if (oldKey !== undefined) this.leave(id, oldKey);
    let b = this.batches.get(key);
    if (!b) {
      b = {
        key,
        material: src.material.clone(),
        members: new Map(),
        geometries: new Map(),
        removed: [],
        mesh: null,
        dirty: true,
      };
      this.batches.set(key, b);
    }
    b.members.set(id, {
      proxy: src.proxy,
      geometryKey: src.geometryKey,
      geometry: src.geometry,
      instanceId: -1,
    });
    this.sources.set(id, key);
    this.mark(b);
  }

  /** Part `id` draws itself again (or is gone). */
  remove(id: Id): void {
    const key = this.sources.get(id);
    if (key !== undefined) this.leave(id, key);
  }

  /** The parts moved (their object or the part itself): their batches rewrite the matrices. */
  touch(ids: Iterable<Id>): void {
    for (const id of ids) {
      const key = this.sources.get(id);
      const b = key === undefined ? undefined : this.batches.get(key);
      if (b) this.mark(b);
    }
  }

  has(id: Id): boolean {
    return this.sources.has(id);
  }

  private leave(id: Id, key: string): void {
    this.sources.delete(id);
    const b = this.batches.get(key);
    const m = b?.members.get(id);
    if (!b || !m) return;
    b.members.delete(id);
    if (m.instanceId >= 0) b.removed.push({ instanceId: m.instanceId, geometryKey: m.geometryKey });
    this.mark(b);
  }

  private mark(b: Batch): void {
    b.dirty = true;
    if (!this.dirty) {
      this.dirty = true;
      this.onChange();
    }
  }

  /**
   * Brings the dirty batches up to date: deletes the instances and geometries that left, drops
   * empty batches, adds the new ones (building a larger mesh when one runs out of room) and
   * copies each member's world matrix into its instance. Returns whether anything changed.
   * Cheap when nothing is dirty; the 3D view calls it before every frame.
   */
  flush(): boolean {
    if (!this.dirty) return false;
    this.dirty = false;
    for (const b of this.batches.values()) {
      if (!b.dirty) continue;
      b.dirty = false;
      this.applyRemovals(b);
      if (b.members.size === 0) {
        this.drop(b);
        continue;
      }
      if (!this.addPending(b)) this.rebuild(b);
      const mesh = b.mesh!;
      for (const m of b.members.values()) {
        m.proxy.updateWorldMatrix(true, false);
        mesh.setMatrixAt(m.instanceId, m.proxy.matrixWorld);
      }
      mesh.computeBoundingSphere();
      mesh.computeBoundingBox();
    }
    return true;
  }

  private applyRemovals(b: Batch): void {
    for (const r of b.removed) {
      b.mesh?.deleteInstance(r.instanceId);
      const g = b.geometries.get(r.geometryKey);
      if (g && --g.instances === 0) {
        b.mesh?.deleteGeometry(g.id);
        b.geometries.delete(r.geometryKey);
        partGeometries.release(r.geometryKey, g.geometry);
      }
    }
    b.removed.length = 0;
  }

  /** Gives every new member an instance in the current mesh; false when it has no room. */
  private addPending(b: Batch): boolean {
    const mesh = b.mesh;
    if (!mesh) return false;
    let instances = 0;
    let vertices = 0;
    let indices = 0;
    const fresh = new Set<string>();
    for (const m of b.members.values()) {
      if (m.instanceId >= 0) continue;
      instances++;
      if (!b.geometries.has(m.geometryKey) && !fresh.has(m.geometryKey)) {
        fresh.add(m.geometryKey);
        vertices += vertexCount(m.geometry);
        indices += indexCount(m.geometry);
      }
    }
    if (instances === 0) return true;
    const room = mesh as unknown as BatchedRoom;
    const freeInstances =
      mesh.maxInstanceCount - room._instanceInfo.length + room._availableInstanceIds.length;
    if (
      instances > freeInstances ||
      room._nextVertexStart + vertices > room._maxVertexCount ||
      room._nextIndexStart + indices > room._maxIndexCount
    )
      return false;
    for (const m of b.members.values()) if (m.instanceId < 0) this.place(b, mesh, m);
    return true;
  }

  private place(b: Batch, mesh: BatchedMesh, m: Member): void {
    let g = b.geometries.get(m.geometryKey);
    if (!g) {
      g = { id: mesh.addGeometry(m.geometry), geometry: m.geometry, instances: 0 };
      b.geometries.set(m.geometryKey, g);
      // the batch holds the geometry for as long as it draws it
      partGeometries.retain(m.geometryKey, m.geometry);
    }
    g.instances++;
    m.instanceId = mesh.addInstance(g.id);
  }

  /** A new mesh with room to spare for every member (doubling); the old one is disposed. */
  private rebuild(b: Batch): void {
    const shapes = new Map<string, BufferGeometry>();
    for (const m of b.members.values()) shapes.set(m.geometryKey, m.geometry);
    let vertices = 0;
    let indices = 0;
    for (const g of shapes.values()) {
      vertices += vertexCount(g);
      indices += indexCount(g);
    }
    if (b.mesh) {
      this.root.remove(b.mesh);
      b.mesh.dispose();
    }
    const old = b.geometries;
    b.geometries = new Map();
    const mesh = new BatchedMesh(
      pow2(b.members.size, 16),
      pow2(vertices, 1024),
      indices > 0 ? pow2(indices, 1024) : 0,
      b.material,
    );
    mesh.name = b.key;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = noRaycast;
    mesh.matrixAutoUpdate = false;
    b.mesh = mesh;
    this.root.add(mesh);
    for (const m of b.members.values()) {
      m.instanceId = -1;
      this.place(b, mesh, m);
    }
    for (const [key, g] of old) partGeometries.release(key, g.geometry);
  }

  private drop(b: Batch): void {
    if (b.mesh) {
      this.root.remove(b.mesh);
      b.mesh.dispose();
    }
    for (const [key, g] of b.geometries) partGeometries.release(key, g.geometry);
    b.material.dispose();
    this.batches.delete(b.key);
  }

  /** Batches and the parts in each (tests and the E2E hook). */
  stats(): { batches: number; parts: number; sizes: Record<string, number> } {
    const sizes: Record<string, number> = {};
    for (const b of this.batches.values()) sizes[b.key] = b.members.size;
    return { batches: this.batches.size, parts: this.sources.size, sizes };
  }
}

let batching = true;
/** Whether objects are drawn through the batches (true; the E2E hook can turn it off to compare). */
export const batchingOn = (): boolean => batching;
/** E2E only: takes effect for objects mounted afterwards (open another project to apply it). */
export function setBatching(on: boolean): void {
  batching = on;
}

/** The 3D view's batcher; `PartBatchLayer` puts its root in the scene and flushes it each frame. */
export const partBatches = new PartBatcher();
