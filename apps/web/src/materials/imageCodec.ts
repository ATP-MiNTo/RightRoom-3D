import type { RgbaImage } from '@rp/calibration';

/** Longest side of a stored original photo and of a baked texture. */
export const MAX_PHOTO_SIDE = 4096;

type Canvas2D = OffscreenCanvas | HTMLCanvasElement;
type Context2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** An OffscreenCanvas where it exists (workers, modern browsers), else a detached canvas element. */
export function makeCanvas(width: number, height: number): Canvas2D {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

export function contextOf(canvas: Canvas2D): Context2D {
  // one call per canvas type: a call on the union can resolve to the wider RenderingContext,
  // depending on the order in which TypeScript checks files
  const ctx: Context2D | null =
    'convertToBlob' in canvas ? canvas.getContext('2d') : canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  return ctx;
}

/** Encodes a canvas to a blob of the given type (the browser may fall back to PNG). */
export function canvasToBlob(canvas: Canvas2D, type: string, quality: number): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode the image'))),
      type,
      quality,
    ),
  );
}

/**
 * Decodes image bytes to RGBA with the long side at most `maxSide`. Transparent areas are
 * flattened onto white. The decoded bitmap is closed as soon as it is drawn.
 */
export async function decodeToRgba(bytes: ArrayBuffer, maxSide: number): Promise<RgbaImage> {
  const bitmap = await createImageBitmap(new Blob([bytes]));
  try {
    const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * k));
    const h = Math.max(1, Math.round(bitmap.height * k));
    const ctx = contextOf(makeCanvas(w, h));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    return { width: w, height: h, data: data.data };
  } finally {
    bitmap.close();
  }
}

/** Encodes pixels as a WebP blob. */
export async function encodeWebp(img: RgbaImage, quality = 0.92): Promise<Blob> {
  const canvas = makeCanvas(img.width, img.height);
  const ctx = contextOf(canvas);
  ctx.putImageData(
    new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.width, img.height),
    0,
    0,
  );
  return canvasToBlob(canvas, 'image/webp', quality);
}
