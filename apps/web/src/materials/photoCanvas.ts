import { MAX_PHOTO_SIDE } from './imageCodec';

/** Longest side of the canvas the popup shows the photo on and samples colours from. */
export const DISPLAY_SIDE = 1024;

/**
 * Draws stored photo bytes onto a canvas of at most `DISPLAY_SIDE` px on the long side, for the
 * popup's photo view. The decoded bitmap is closed as soon as it is drawn. Rejects when the
 * bytes cannot be decoded.
 */
export async function decodeToCanvas(bytes: ArrayBuffer): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(new Blob([bytes]));
  try {
    const k = Math.min(1, DISPLAY_SIDE / Math.max(bitmap.width, bitmap.height), MAX_PHOTO_SIDE);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * k));
    canvas.height = Math.max(1, Math.round(bitmap.height * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}
