import { useEffect, useMemo, useRef } from 'react';
import type { Mm } from '@rp/units';
import type { PreviewFrame } from './calibrationClient';
import type { Tiling } from './calibrationDraft';

const WIDTH = 480;
const HEIGHT = 320;
const BACKDROP = '#d9d5cd';
const TILE_CAP = 512;

type Size = { w: Mm; h: Mm };

/** Millimetres the sample panel spans: at least three tiles across, never less than 60 cm. */
export const sampleWidthMm = (size: Size): number => Math.min(6000, Math.max(600, size.w * 3));

function tileFromFrame(frame: PreviewFrame): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = frame.width;
  c.height = frame.height;
  c.getContext('2d')?.putImageData(
    new ImageData(new Uint8ClampedArray(frame.buffer), frame.width, frame.height),
    0,
    0,
  );
  return c;
}

/** The unprocessed photo cropped to the tile's aspect ratio, as the "before" tile. */
function tileFromPhoto(photo: HTMLCanvasElement, size: Size): HTMLCanvasElement {
  const k = TILE_CAP / Math.max(size.w, size.h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(size.w * k));
  c.height = Math.max(1, Math.round(size.h * k));
  const aspect = c.width / c.height;
  let sw = photo.width;
  let sh = photo.width / aspect;
  if (sh > photo.height) {
    sh = photo.height;
    sw = photo.height * aspect;
  }
  c.getContext('2d')?.drawImage(
    photo,
    (photo.width - sw) / 2,
    (photo.height - sh) / 2,
    sw,
    sh,
    0,
    0,
    c.width,
    c.height,
  );
  return c;
}

/** Four copies of the tile with every other one flipped, so a repeat of it mirrors. */
function mirrored(tile: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = tile.width * 2;
  c.height = tile.height * 2;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  for (const [fx, fy] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    ctx.save();
    ctx.translate(fx < 0 ? tile.width * 2 : 0, fy < 0 ? tile.height * 2 : 0);
    ctx.scale(fx, fy);
    // after a flip the canvas covers -2w..0 (shifted back to 0..2w), so drawing at 0 lands in the
    // quadrant the translate points at
    ctx.drawImage(tile, 0, 0);
    ctx.restore();
  }
  return c;
}

function paintSurface(
  ctx: CanvasRenderingContext2D,
  tile: HTMLCanvasElement,
  size: Size,
  tiling: Tiling,
): void {
  const perMm = WIDTH / sampleWidthMm(size);
  const tw = size.w * perMm;
  const th = size.h * perMm;
  ctx.imageSmoothingQuality = 'high';
  if (tiling === 'stretch') {
    ctx.fillStyle = BACKDROP;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.drawImage(tile, 0, 0, tw, th);
    return;
  }
  const source = tiling === 'mirror' ? mirrored(tile) : tile;
  const pattern = ctx.createPattern(source, 'repeat');
  if (!pattern) return;
  pattern.setTransform(new DOMMatrix().scale(tw / tile.width, th / tile.height));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

export interface SamplePreviewProps {
  /** The original photo on a canvas, for the "before" side. */
  photo: HTMLCanvasElement | null;
  /** The latest calibrated preview, or null before the first one arrives. */
  frame: PreviewFrame | null;
  /** The real size of one tile, or null while the typed size is invalid. */
  size: Size | null;
  tiling: Tiling;
  /** Where the before/after divide sits, 0 (all after) to 100 (all before). */
  split: number;
  onSplit: (split: number) => void;
}

/**
 * A sample surface with the material tiled on it at its real size: the original photo on the
 * left of the divider, the calibrated result on the right.
 */
export function SamplePreview({ photo, frame, size, tiling, split, onSplit }: SamplePreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const after = useMemo(() => (frame ? tileFromFrame(frame) : null), [frame]);
  const before = useMemo(() => (photo && size ? tileFromPhoto(photo, size) : null), [photo, size]);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = BACKDROP;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (!size) return;
    const x = Math.round((WIDTH * split) / 100);
    if (before && x > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, x, HEIGHT);
      ctx.clip();
      paintSurface(ctx, before, size, tiling);
      ctx.restore();
    }
    if (after && x < WIDTH) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, 0, WIDTH - x, HEIGHT);
      ctx.clip();
      paintSurface(ctx, after, size, tiling);
      ctx.restore();
    }
    if (x > 0 && x < WIDTH) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 1, 0, 2, HEIGHT);
    }
  }, [before, after, size, tiling, split]);

  return (
    <div className="sample-preview">
      <div className="sample-frame">
        <canvas
          ref={canvas}
          width={WIDTH}
          height={HEIGHT}
          role="img"
          aria-label="Preview on a sample surface"
          data-testid="sample-canvas"
        />
        <span className="sample-tag sample-before">Before</span>
        <span className="sample-tag sample-after">After</span>
        {!frame && (
          <span className="sample-status" data-testid="preview-status">
            Preparing preview…
          </span>
        )}
      </div>
      <label className="sample-split">
        Compare
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          aria-label="Compare before and after"
          data-testid="compare-split"
          value={split}
          onChange={(e) => onSplit(Number(e.target.value))}
        />
      </label>
    </div>
  );
}
