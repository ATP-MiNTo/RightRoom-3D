import { BatchedMesh, Group, Matrix4, Mesh, type MeshStandardMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { PartShape } from '@rp/schema';
import { PartBatcher } from './partBatches';
import {
  RefCache,
  lookKey,
  materialFor,
  partGeometries,
  partMaterials,
  shapeKey,
} from './partCache';

const box = (x: number, y = 100, z = 100): PartShape => ({ kind: 'box', size: { x, y, z } });

/** A proxy mesh placed like a part: an object group at (x, 0, z) holding the part. */
function proxyAt(x: number, z: number, shape: PartShape) {
  const key = shapeKey(shape);
  const geometry = partGeometries.get(key);
  const object = new Group();
  object.position.set(x, 0, z);
  const mesh = new Mesh(geometry);
  object.add(mesh);
  return { object, mesh, key, geometry };
}

function source(
  p: ReturnType<typeof proxyAt>,
  material: { key: string; material: MeshStandardMaterial },
) {
  return {
    proxy: p.mesh,
    geometryKey: p.key,
    geometry: p.geometry,
    materialKey: material.key,
    material: material.material,
  };
}

const meshesOf = (b: PartBatcher) => b.root.children as BatchedMesh[];
const look = (color: string) => materialFor({ color, roughness: 0.5, map: null, normalMap: null });

describe('RefCache', () => {
  it('shares one value per key and disposes it with the last holder', () => {
    const dispose = vi.fn();
    const cache = new RefCache((key: string) => ({ key, dispose }));
    const a = cache.get('k');
    expect(cache.get('k')).toBe(a);
    cache.retain('k', a);
    cache.retain('k', a);
    cache.release('k', a);
    expect(dispose).not.toHaveBeenCalled();
    cache.release('k', a);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(cache.has('k')).toBe(false);
    expect(cache.get('k')).not.toBe(a);
  });

  it('keeps a value alive for a holder whose key a newer value took', () => {
    const disposed: string[] = [];
    let n = 0;
    const cache = new RefCache(() => {
      const name = `v${++n}`;
      return { name, dispose: () => disposed.push(name) };
    });
    const v1 = cache.get('k');
    cache.retain('k', v1);
    const held = v1;
    cache.release('k', v1); // the last holder let go: v1 is gone
    const v2 = cache.get('k');
    cache.retain('k', v2);
    cache.retain('k', held); // a late holder of v1
    expect(disposed).toEqual(['v1']);
    cache.release('k', held);
    expect(disposed).toEqual(['v1', 'v1']);
    expect(cache.stats()).toEqual({ entries: 1, holders: 1 });
  });
});

describe('part caches', () => {
  it('keys shapes exactly and builds the same geometry once', () => {
    expect(shapeKey(box(450, 40, 450))).toBe('box:450,40,450');
    expect(shapeKey({ kind: 'cylinder', radius: 180, height: 40 })).toBe('cylinder:180,40');
    expect(shapeKey({ kind: 'lshape', size: { x: 1, y: 2, z: 3 }, cut: { x: 4, y: 5 } })).toBe(
      'lshape:1,2,3:4,5',
    );
    const g = partGeometries.get('box:450,40,450');
    expect(partGeometries.get('box:450,40,450')).toBe(g);
    g.computeBoundingBox();
    const max = g.boundingBox!.max;
    expect([max.x, max.y, max.z].map((v) => Math.round(v * 1000))).toEqual([225, 20, 225]);
  });

  it('gives one material per look, with the look in its key', () => {
    const a = look('#112233');
    expect(look('#112233').material).toBe(a.material);
    expect(look('#112234').key).not.toBe(a.key);
    expect(a.material.color.getHexString()).toBe('112233');
    expect(a.material.roughness).toBe(0.5);
    expect(lookKey({ color: '#112233', roughness: 0.5, map: null, normalMap: null })).toBe(a.key);
  });
});

describe('PartBatcher', () => {
  it('draws parts of one look in one batch, at their proxies, and asks for a flush once', () => {
    const b = new PartBatcher();
    const onChange = vi.fn();
    b.onChange = onChange;
    const m = look('#aa0000');
    const parts = [proxyAt(1, 2, box(450)), proxyAt(3, 4, box(450)), proxyAt(5, 6, box(300))];
    parts.forEach((p, i) => b.add(`p${i}`, source(p, m)));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(b.flush()).toBe(true);
    expect(b.flush()).toBe(false);
    const [mesh, ...rest] = meshesOf(b);
    expect(rest).toEqual([]);
    expect(mesh).toBeInstanceOf(BatchedMesh);
    expect(mesh!.instanceCount).toBe(3);
    expect(mesh!.castShadow && mesh!.receiveShadow).toBe(true);
    // the batch draws its own copy of the look
    expect(mesh!.material).not.toBe(m.material);
    expect((mesh!.material as MeshStandardMaterial).color.getHexString()).toBe('aa0000');
    const at = new Matrix4();
    mesh!.getMatrixAt(1, at);
    expect(at.elements[12]).toBe(3);
    expect(at.elements[14]).toBe(4);
    expect(b.stats()).toMatchObject({ batches: 1, parts: 3 });
  });

  it('splits batches by look and by indexed or not, and moves a part between them', () => {
    const b = new PartBatcher();
    const red = look('#ff0000');
    const blue = look('#0000ff');
    const p0 = proxyAt(0, 0, box(100));
    const p1 = proxyAt(1, 0, box(100));
    const wedge = proxyAt(2, 0, { kind: 'wedge', size: { x: 100, y: 100, z: 100 } });
    b.add('a', source(p0, red));
    b.add('b', source(p1, blue));
    b.add('w', source(wedge, red));
    b.flush();
    expect(b.stats().batches).toBe(3);
    b.add('b', source(p1, red));
    b.flush();
    expect(Object.values(b.stats().sizes).sort()).toEqual([1, 2]);
    expect(meshesOf(b)).toHaveLength(2);
  });

  it('rewrites matrices only when touched, and only for the touched batch', () => {
    const b = new PartBatcher();
    const p = proxyAt(0, 0, box(100));
    b.add('a', source(p, look('#010101')));
    b.flush();
    p.object.position.x = 7;
    expect(b.flush()).toBe(false);
    b.touch(['a', 'unknown']);
    expect(b.flush()).toBe(true);
    const at = new Matrix4();
    meshesOf(b)[0]!.getMatrixAt(0, at);
    expect(at.elements[12]).toBe(7);
  });

  it('grows by building a larger mesh, and keeps every instance', () => {
    const b = new PartBatcher();
    const m = look('#020202');
    for (let i = 0; i < 16; i++) b.add(`p${i}`, source(proxyAt(i, 0, box(100)), m));
    b.flush();
    const first = meshesOf(b)[0]!;
    expect(first.maxInstanceCount).toBe(16);
    b.add('p16', source(proxyAt(16, 0, box(100)), m));
    b.flush();
    const grown = meshesOf(b);
    expect(grown).toHaveLength(1);
    expect(grown[0]).not.toBe(first);
    expect(grown[0]!.maxInstanceCount).toBe(32);
    expect(grown[0]!.instanceCount).toBe(17);
    const at = new Matrix4();
    for (let i = 0; i <= 16; i++) {
      grown[0]!.getMatrixAt(i, at);
      expect(at.elements[12]).toBe(i);
    }
  });

  it('drops an empty batch and gives back its geometry and material', () => {
    const b = new PartBatcher();
    const shape = box(123, 45, 67);
    const p = proxyAt(0, 0, shape);
    const m = look('#030303');
    // the part holds its geometry and material, like PartMesh does
    partGeometries.retain(p.key, p.geometry);
    partMaterials.retain(m.key, m.material);
    b.add('a', source(p, m));
    b.flush();
    const batchMaterial = meshesOf(b)[0]!.material as MeshStandardMaterial;
    const disposed = vi.fn();
    batchMaterial.addEventListener('dispose', disposed);
    const geometryDisposed = vi.fn();
    p.geometry.addEventListener('dispose', geometryDisposed);
    b.remove('a');
    expect(b.has('a')).toBe(false);
    b.flush();
    expect(meshesOf(b)).toEqual([]);
    expect(disposed).toHaveBeenCalled();
    // the part still holds the geometry; its own release frees it
    expect(geometryDisposed).not.toHaveBeenCalled();
    partGeometries.release(p.key, p.geometry);
    partMaterials.release(m.key, m.material);
    expect(geometryDisposed).toHaveBeenCalled();
    expect(partGeometries.has(p.key)).toBe(false);
  });

  it('deletes a geometry from the batch with its last instance', () => {
    const b = new PartBatcher();
    const m = look('#040404');
    b.add('a', source(proxyAt(0, 0, box(11)), m));
    b.add('b', source(proxyAt(1, 0, box(12)), m));
    b.flush();
    b.remove('b');
    b.flush();
    const mesh = meshesOf(b)[0]!;
    expect(mesh.instanceCount).toBe(1);
    // the freed space is reused once the mesh is rebuilt; a new shape still fits
    b.add('c', source(proxyAt(2, 0, box(13)), m));
    b.flush();
    expect(meshesOf(b)[0]!.instanceCount).toBe(2);
  });
});
