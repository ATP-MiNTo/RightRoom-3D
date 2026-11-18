import { useEffect, useState } from 'react';
import type { Material } from '@rp/schema';
import { cachedAsset, loadAssets } from '../persistence/assets';
import { getDb } from '../persistence/db';
import { materialColorHex } from '../store/materialStore';

const SIZE = 48;
/** One decoded thumbnail (a small data URL, or null when it could not be made) per asset. */
const results = new Map<string, Promise<string | null>>();
const queue = new Set<string>();
const waiting = new Map<string, (url: string | null) => void>();

async function make(hash: string): Promise<string | null> {
  const bytes = cachedAsset(hash);
  if (!bytes) return null;
  try {
    // decoded straight to the small size, so a 4096 px texture is never held for a swatch
    const bitmap = await createImageBitmap(new Blob([bytes]), {
      resizeWidth: SIZE,
      resizeHeight: SIZE,
      resizeQuality: 'medium',
    });
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  }
}

/** Reads every queued asset in one batch, then makes their thumbnails. */
async function flush(): Promise<void> {
  const hashes = [...queue];
  queue.clear();
  try {
    await loadAssets(getDb(), hashes);
  } catch {
    // fall through: thumbnails of unreadable assets come out null
  }
  await Promise.all(
    hashes.map(async (h) => {
      const url = await make(h);
      waiting.get(h)?.(url);
      waiting.delete(h);
    }),
  );
}

/** A small data URL of a stored image, made once per asset. Requests in one tick share one read. */
export function thumbnailOf(hash: string): Promise<string | null> {
  let result = results.get(hash);
  if (!result) {
    result = new Promise<string | null>((resolve) => {
      waiting.set(hash, resolve);
      queue.add(hash);
      if (queue.size === 1) queueMicrotask(() => void flush());
    });
    results.set(hash, result);
  }
  return result;
}

/** The thumbnail of a stored image, or null until it is ready (or if it cannot be made). */
export function useThumbnail(hash: string | undefined): string | null {
  const [state, setState] = useState<{ hash: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!hash) return;
    let alive = true;
    void thumbnailOf(hash).then((url) => {
      if (alive) setState({ hash, url });
    });
    return () => {
      alive = false;
    };
  }, [hash]);
  return state && state.hash === hash ? state.url : null;
}

/**
 * The CSS background for a material's swatch: the albedo thumbnail of a photo material once it is
 * ready, else the flat fallback colour; the colour of a colour fill. Null for no material.
 */
export function useSwatchBackground(material: Material | undefined): string | null {
  const albedo = material?.source.kind === 'photo' ? material.source.albedoAssetId : undefined;
  const thumb = useThumbnail(albedo);
  if (!material) return null;
  return thumb ? `center / cover url(${thumb})` : materialColorHex(material);
}
