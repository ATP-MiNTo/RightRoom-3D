import { textureRepeat } from '@rp/calibration';
import type { Id, Material } from '@rp/schema';
import {
  ClampToEdgeWrapping,
  MirroredRepeatWrapping,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from 'three';
import { cachedAsset, loadAssets } from '../persistence/assets';
import { getDb } from '../persistence/db';
import { useMaterials } from '../store/materialStore';

/** The three.js textures of one photo material. */
export interface PhotoTextures {
  map: Texture;
  normalMap: Texture | null;
}

type Photo = Extract<Material['source'], { kind: 'photo' }>;

interface Entry {
  signature: string;
  textures: PhotoTextures | null;
  /** Image data the textures were made from; closed when the entry is disposed. */
  bitmaps: ImageBitmap[];
  disposed: boolean;
}

/** What a texture is built from; a change in any of it needs new GPU textures. */
const signatureOf = (p: Photo): string => `${p.albedoAssetId}|${p.normalAssetId ?? ''}|${p.tiling}`;

const WRAP = {
  repeat: RepeatWrapping,
  mirror: MirroredRepeatWrapping,
  stretch: ClampToEdgeWrapping,
} as const;

function makeTexture(bitmap: ImageBitmap, photo: Photo, colour: boolean): Texture {
  const t = new Texture(bitmap);
  t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = WRAP[photo.tiling];
  t.anisotropy = 8; // three.js clamps this to what the GPU supports
  t.generateMipmaps = true;
  // the bitmaps are decoded flipped, because a bitmap cannot be flipped at upload
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/**
 * GPU textures for photo materials, one entry per material id. Albedo and normal blobs come
 * from the asset store; all the blobs that missing entries need are read in one batch. A
 * material whose photo assets, or tiling, changed gets new textures, and the old ones are
 * disposed, as are those of a deleted material. Until the textures are ready (or if an asset is
 * missing) `get` returns null and the caller draws the flat colour.
 */
class TextureCache {
  private entries = new Map<Id, Entry>();
  private queue = new Set<Id>();
  private listeners = new Set<() => void>();
  private wired = false;
  /** Bumped when textures arrive or go away, for `useSyncExternalStore`. */
  version = 0;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;

  private notify(): void {
    this.version++;
    for (const l of [...this.listeners]) l();
  }

  /** Drops entries of materials that were deleted or whose photo changed. */
  private wire(): void {
    if (this.wired) return;
    this.wired = true;
    useMaterials.subscribe((state, previous) => {
      if (state.items === previous.items) return;
      let changed = false;
      for (const [id, entry] of this.entries) {
        const m = state.items[id];
        if (m?.source.kind === 'photo' && signatureOf(m.source) === entry.signature) continue;
        this.drop(id);
        changed = true;
      }
      if (changed) this.notify();
    });
  }

  private drop(id: Id): void {
    const entry = this.entries.get(id);
    this.entries.delete(id);
    this.queue.delete(id);
    if (!entry) return;
    entry.disposed = true;
    entry.textures?.map.dispose();
    entry.textures?.normalMap?.dispose();
    for (const b of entry.bitmaps) b.close();
  }

  /**
   * The ready textures of a photo material with their repeat set from its real size (one UV unit
   * is one metre), or null while loading, on failure, or for a colour material. Asks for the
   * textures the first time a material is seen.
   */
  get(material: Material | undefined): PhotoTextures | null {
    if (material?.source.kind !== 'photo') return null;
    this.wire();
    const photo = material.source;
    const signature = signatureOf(photo);
    let entry = this.entries.get(material.id);
    if (entry && entry.signature !== signature) {
      this.drop(material.id);
      entry = undefined;
    }
    if (!entry) {
      entry = { signature, textures: null, bitmaps: [], disposed: false };
      this.entries.set(material.id, entry);
      this.queue.add(material.id);
      if (this.queue.size === 1) queueMicrotask(() => void this.flush());
    }
    const textures = entry.textures;
    if (textures) {
      const r = textureRepeat(photo.realSize);
      textures.map.repeat.set(r.x, r.y);
      textures.normalMap?.repeat.set(r.x, r.y);
    }
    return textures;
  }

  /** Reads every queued material's assets in one batch and builds their textures. */
  private async flush(): Promise<void> {
    const ids = [...this.queue];
    this.queue.clear();
    const wanted = ids.flatMap((id) => {
      const m = useMaterials.getState().items[id];
      const entry = this.entries.get(id);
      return m?.source.kind === 'photo' && entry ? [{ id, photo: m.source, entry }] : [];
    });
    if (wanted.length === 0) return;
    try {
      await loadAssets(
        getDb(),
        wanted.flatMap((w) => [
          w.photo.albedoAssetId,
          ...(w.photo.normalAssetId ? [w.photo.normalAssetId] : []),
        ]),
      );
    } catch {
      return;
    }
    await Promise.all(wanted.map((w) => this.build(w.photo, w.entry)));
    this.notify();
  }

  private async build(photo: Photo, entry: Entry): Promise<void> {
    const decode = async (hash: string): Promise<ImageBitmap | null> => {
      const bytes = cachedAsset(hash);
      if (!bytes) return null;
      try {
        return await createImageBitmap(new Blob([bytes]), { imageOrientation: 'flipY' });
      } catch {
        return null;
      }
    };
    const [albedo, normal] = await Promise.all([
      decode(photo.albedoAssetId),
      photo.normalAssetId ? decode(photo.normalAssetId) : Promise.resolve(null),
    ]);
    const bitmaps = [albedo, normal].filter((b): b is ImageBitmap => b !== null);
    if (entry.disposed || !albedo) {
      // replaced or deleted while loading, or the albedo is missing: draw flat
      for (const b of bitmaps) b.close();
      return;
    }
    entry.bitmaps = bitmaps;
    entry.textures = {
      map: makeTexture(albedo, photo, true),
      normalMap: normal ? makeTexture(normal, photo, false) : null,
    };
  }

  /** Disposes every texture. For tests and teardown. */
  clear(): void {
    for (const id of [...this.entries.keys()]) this.drop(id);
    this.notify();
  }
}

export const textureCache = new TextureCache();
