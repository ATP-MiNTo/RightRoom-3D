/**
 * Draws an SVG string onto a canvas through a Blob URL and an `Image`, on a white background (the
 * export builds the SVG as a string, so no XMLSerializer step is needed). The object URL is revoked and the canvas is
 * shrunk to nothing afterwards, so no large bitmap outlives the export.
 */

export class RasterError extends Error {}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new RasterError('The plan drawing could not be read as an image.'));
    img.src = url;
  });
}

/** Gives a canvas back its memory. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

export interface Raster {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

/**
 * Draws the SVG at `width` x `height` pixels and hands the canvas to `draw`, then releases it,
 * whatever `draw` does.
 */
export async function withRaster<T>(
  svg: string,
  width: number,
  height: number,
  draw: (r: Raster) => Promise<T> | T,
): Promise<T> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  const canvas = document.createElement('canvas');
  try {
    const img = await loadImage(url);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width !== width || canvas.height !== height)
      throw new RasterError(`This browser could not make a ${width} x ${height} pixel image.`);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return await draw({ canvas, ctx });
  } finally {
    URL.revokeObjectURL(url);
    releaseCanvas(canvas);
  }
}

/** The canvas as a file, or a clear error when the browser gives nothing back. */
export function canvasBlob(
  canvas: HTMLCanvasElement,
  type: 'image/png' | 'image/jpeg',
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b
          ? resolve(b)
          : reject(
              new RasterError('The browser could not encode the image; try a lower resolution.'),
            ),
      type,
      quality,
    ),
  );
}
