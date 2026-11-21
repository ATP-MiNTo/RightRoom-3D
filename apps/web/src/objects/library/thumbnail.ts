import { useEffect, useState } from 'react';
import { partFootprint, shapeExtent } from '@rp/geometry';
import type { Id, LibraryItem, PartTemplate } from '@rp/schema';
import { cachedAsset, loadAssets, putAsset } from '../../persistence/assets';
import { getDb } from '../../persistence/db';
import { materialColorHex, useMaterials } from '../../store/materialStore';

/** Side of the stored thumbnail in pixels; rows draw it at 40 CSS px, so it is sharp at 2x. */
export const THUMB_PX = 96;
const PAD = 6;

/** The subset of a 2D context the drawing uses, so it can be tested with a recording fake. */
export interface ThumbContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  fill(): void;
  stroke(): void;
}

/** `hex` mixed towards black by `t` (0..1). */
function darken(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c * (1 - t));
  const [r, g, b] = [mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255)];
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/**
 * Draws the parts seen from straight above into a `px` square: each part's footprint (circle,
 * L polygon or rectangle, as the plan draws it), lowest top first so higher parts cover lower
 * ones, filled with its material's flat colour, darker the lower it reaches. Returns false
 * when there is nothing to draw.
 */
export function drawThumbnail(
  ctx: ThumbContext,
  parts: readonly PartTemplate[],
  colourOf: (materialId: Id | undefined) => string,
  px = THUMB_PX,
): boolean {
  if (parts.length === 0) return false;
  const tops = parts.map((p) => p.position.y + shapeExtent(p.shape).y / 2);
  const feet = parts.map((p) => partFootprint(p));
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const f of feet) {
    const pts =
      f.kind === 'circle'
        ? [
            { x: f.cx - f.r, y: f.cy - f.r },
            { x: f.cx + f.r, y: f.cy + f.r },
          ]
        : f.points;
    for (const q of pts) {
      minX = Math.min(minX, q.x);
      maxX = Math.max(maxX, q.x);
      minZ = Math.min(minZ, q.y);
      maxZ = Math.max(maxZ, q.y);
    }
  }
  const span = Math.max(maxX - minX, maxZ - minZ, 1);
  const k = (px - PAD * 2) / span;
  const ox = px / 2 - ((minX + maxX) / 2) * k;
  const oz = px / 2 - ((minZ + maxZ) / 2) * k;
  const lo = Math.min(...tops);
  const hi = Math.max(...tops);
  const order = parts.map((_, i) => i).sort((a, b) => tops[a]! - tops[b]!);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(30, 30, 30, 0.9)';
  for (const i of order) {
    const f = feet[i]!;
    const t = hi > lo ? (tops[i]! - lo) / (hi - lo) : 1;
    ctx.fillStyle = darken(colourOf(parts[i]!.materialId), 0.45 * (1 - t));
    ctx.beginPath();
    if (f.kind === 'circle')
      ctx.arc(ox + f.cx * k, oz + f.cy * k, Math.max(1, f.r * k), 0, Math.PI * 2);
    else {
      f.points.forEach((q, j) =>
        j === 0 ? ctx.moveTo(ox + q.x * k, oz + q.y * k) : ctx.lineTo(ox + q.x * k, oz + q.y * k),
      );
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
  }
  return true;
}

const colourOfMaterial = (id: Id | undefined): string =>
  materialColorHex(id === undefined ? undefined : useMaterials.getState().items[id]);

/**
 * PNG bytes of an item's top-down thumbnail, drawn on an OffscreenCanvas (no WebGL, so it works
 * while the 3D view or the maker owns the only WebGL canvas). Null when the browser has no
 * OffscreenCanvas 2D (as in jsdom) or there is nothing to draw.
 */
export async function renderThumbnail(parts: readonly PartTemplate[]): Promise<ArrayBuffer | null> {
  if (typeof OffscreenCanvas === 'undefined') return null;
  try {
    const canvas = new OffscreenCanvas(THUMB_PX, THUMB_PX);
    const ctx = canvas.getContext('2d');
    if (!ctx || !drawThumbnail(ctx, parts, colourOfMaterial)) return null;
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return await blob.arrayBuffer();
  } catch {
    return null;
  }
}

/**
 * The item with a fresh thumbnail stored as an asset, or, when none can be made, without one (a
 * stale thumbnail of older parts is never kept). Never throws: a thumbnail is optional.
 */
export async function withThumbnail(item: LibraryItem): Promise<LibraryItem> {
  const { thumbnailAssetId: _old, ...rest } = item;
  const bytes = await renderThumbnail(item.parts);
  if (!bytes) return rest;
  try {
    const hash = await putAsset(getDb(), bytes, 'image/png');
    return { ...rest, thumbnailAssetId: hash };
  } catch {
    return rest;
  }
}

/* ---- Display cache ---------------------------------------------------------------------- */

/** One object URL (or null when it cannot be made) per thumbnail asset, made once. */
const urls = new Map<string, Promise<string | null>>();
const queue = new Set<string>();
const waiting = new Map<string, (url: string | null) => void>();

function urlOf(hash: string): string | null {
  const bytes = cachedAsset(hash);
  if (!bytes || typeof URL.createObjectURL !== 'function') return null;
  return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
}

/** Reads every queued thumbnail in one batch. */
async function flush(): Promise<void> {
  const hashes = [...queue];
  queue.clear();
  try {
    await loadAssets(getDb(), hashes);
  } catch {
    // unreadable thumbnails come out null and show the placeholder
  }
  for (const h of hashes) {
    waiting.get(h)?.(urlOf(h));
    waiting.delete(h);
  }
}

/** The display URL of a stored thumbnail. Requests made in one tick share one read. */
export function libraryThumbnailUrl(hash: string): Promise<string | null> {
  let result = urls.get(hash);
  if (!result) {
    result = new Promise<string | null>((resolve) => {
      waiting.set(hash, resolve);
      queue.add(hash);
      if (queue.size === 1) queueMicrotask(() => void flush());
    });
    urls.set(hash, result);
  }
  return result;
}

/** The thumbnail URL of an item, or null while it loads, when it has none, or when it failed. */
export function useLibraryThumbnail(hash: string | undefined): string | null {
  const [state, setState] = useState<{ hash: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!hash) return;
    let alive = true;
    void libraryThumbnailUrl(hash).then((url) => {
      if (alive) setState({ hash, url });
    });
    return () => {
      alive = false;
    };
  }, [hash]);
  return state && hash && state.hash === hash ? state.url : null;
}

/** Test seam: forgets every cached URL. */
export function resetLibraryThumbnails(): void {
  urls.clear();
  queue.clear();
  waiting.clear();
}
