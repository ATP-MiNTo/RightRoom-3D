import { Box3, Vector3, type Object3D } from 'three';
import { cachedAsset, loadAssets } from '../persistence/assets';
import { getDb } from '../persistence/db';
import type { ModelBounds } from './glbFit';

export interface ParsedModel {
  scene: Object3D;
  /** Measured once on the parsed scene, before any part transform is applied. */
  bounds: ModelBounds;
}

const parsed = new Map<string, Promise<ParsedModel>>();

function measure(scene: Object3D): ModelBounds {
  const box = new Box3().setFromObject(scene);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  return {
    size: { x: size.x, y: size.y, z: size.z },
    centre: { x: centre.x, y: centre.y, z: centre.z },
  };
}

/**
 * Parses a model once per hash. Bytes that are not in memory yet (a library model placed into a
 * project opened from another session) are read from IndexedDB first. A failure is not cached,
 * so the next render retries.
 */
export function parseGlb(hash: string): Promise<ParsedModel> {
  let p = parsed.get(hash);
  if (!p) {
    p = (async () => {
      if (!cachedAsset(hash)) await loadAssets(getDb(), [hash]);
      const data = cachedAsset(hash);
      if (!data) throw new Error(`asset ${hash} is not loaded`);
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const gltf = await new GLTFLoader().parseAsync(data.slice(0), '');
      return { scene: gltf.scene, bounds: measure(gltf.scene) };
    })();
    parsed.set(hash, p);
    const failed = p;
    failed.catch(() => {
      if (parsed.get(hash) === failed) parsed.delete(hash);
    });
  }
  return p;
}
