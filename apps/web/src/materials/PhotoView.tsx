import type { Quad } from '@rp/calibration';
import type { ImagePoint } from '@rp/schema';
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';

export type PhotoMode = 'corners' | 'line' | 'pick';

export const CORNER_LABELS = [
  'Top left corner',
  'Top right corner',
  'Bottom right corner',
  'Bottom left corner',
] as const;

const NUDGE = 0.002;
const NUDGE_BIG = 0.02;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export interface PhotoViewProps {
  /** The photo, already drawn on a canvas. */
  source: HTMLCanvasElement;
  mode: PhotoMode;
  corners: Quad;
  line?: { a: ImagePoint; b: ImagePoint };
  picked?: ImagePoint;
  onCorners: (corners: Quad) => void;
  onLine: (a: ImagePoint, b: ImagePoint) => void;
  onPick: (p: ImagePoint) => void;
}

/**
 * The original photo with the four corner handles over it, a draw-line mode for a known length
 * and an eyedropper mode. Positions are 0..1 of the photo, so they do not depend on its size on
 * screen. Corners move by dragging or with the arrow keys (Shift for bigger steps).
 */
export function PhotoView({
  source,
  mode,
  corners,
  line,
  picked,
  onCorners,
  onLine,
  onPick,
}: PhotoViewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ corner: number } | { start: ImagePoint } | null>(null);

  useEffect(() => {
    canvas.current?.getContext('2d')?.drawImage(source, 0, 0);
  }, [source]);

  const pointOf = (e: { clientX: number; clientY: number }): ImagePoint => {
    const r = frame.current!.getBoundingClientRect();
    return {
      x: clamp01((e.clientX - r.left) / Math.max(1, r.width)),
      y: clamp01((e.clientY - r.top) / Math.max(1, r.height)),
    };
  };
  const moveCorner = (i: number, p: ImagePoint) => {
    const next = corners.map((c, k) => (k === i ? p : c)) as Quad;
    onCorners(next);
  };

  const onCornerKey = (i: number, e: KeyboardEvent) => {
    const step = e.shiftKey ? NUDGE_BIG : NUDGE;
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const delta = d[e.key];
    if (!delta) return;
    e.preventDefault();
    const c = corners[i]!;
    moveCorner(i, { x: clamp01(c.x + delta[0]), y: clamp01(c.y + delta[1]) });
  };

  const onFrameDown = (e: PointerEvent) => {
    if (mode !== 'line') return;
    const p = pointOf(e);
    drag.current = { start: p };
    frame.current!.setPointerCapture(e.pointerId);
    onLine(p, p);
  };
  const onFrameMove = (e: PointerEvent) => {
    const d = drag.current;
    if (d && 'start' in d) onLine(d.start, pointOf(e));
  };
  const onFrameUp = (e: PointerEvent) => {
    if (drag.current && 'start' in drag.current) {
      frame.current!.releasePointerCapture(e.pointerId);
      drag.current = null;
    }
  };

  return (
    <div
      ref={frame}
      className={`photo-view photo-mode-${mode}`}
      data-testid="photo-view"
      style={{
        aspectRatio: `${source.width} / ${source.height}`,
        // never taller than 60% of the window, keeping the photo's proportions
        width: `min(100%, calc(60vh * ${source.width / source.height}))`,
      }}
      onPointerDown={onFrameDown}
      onPointerMove={onFrameMove}
      onPointerUp={onFrameUp}
      onClick={(e) => {
        if (mode === 'pick') onPick(pointOf(e));
      }}
    >
      <canvas ref={canvas} width={source.width} height={source.height} aria-hidden="true" />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polygon
          className="photo-quad"
          points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
        />
        {line && (
          <line
            className="photo-line"
            x1={line.a.x * 100}
            y1={line.a.y * 100}
            x2={line.b.x * 100}
            y2={line.b.y * 100}
          />
        )}
      </svg>
      {picked && (
        <span
          className="photo-pick"
          data-testid="picked-point"
          style={{ left: `${picked.x * 100}%`, top: `${picked.y * 100}%` }}
        />
      )}
      {corners.map((c, i) => (
        <button
          key={CORNER_LABELS[i]}
          type="button"
          className="corner-handle"
          aria-label={CORNER_LABELS[i]}
          data-testid={`corner-${i}`}
          disabled={mode !== 'corners'}
          style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
          onKeyDown={(e) => onCornerKey(i, e)}
          onPointerDown={(e) => {
            drag.current = { corner: i };
            e.currentTarget.setPointerCapture(e.pointerId);
            e.stopPropagation();
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d && 'corner' in d && d.corner === i) moveCorner(i, pointOf(e));
          }}
          onPointerUp={(e) => {
            e.currentTarget.releasePointerCapture(e.pointerId);
            drag.current = null;
          }}
        />
      ))}
    </div>
  );
}
