import type { PointerEvent as ReactPointerEvent } from 'react';

interface Handlers {
  /** Called at most once per animation frame with the pointer's offset from where the drag began. */
  live: (dx: number, dy: number) => void;
  /** Called once on release, with the final offset. A cancelled pointer calls `live(0, 0)` instead. */
  commit: (dx: number, dy: number) => void;
}

/**
 * Starts a pointer drag on the event's element with pointer capture, like `Splitter`: live updates
 * once per frame, one commit on release. A body class sets the cursor and stops text selection.
 */
export function beginDrag(
  e: ReactPointerEvent<HTMLElement>,
  cursor: 'moving' | 'resizing-corner',
  { live, commit }: Handlers,
): void {
  if (e.button !== 0) return;
  const el = e.currentTarget;
  const { pointerId, clientX: x0, clientY: y0 } = e;
  el.setPointerCapture?.(pointerId);
  document.body.classList.add(cursor);
  let dx = 0;
  let dy = 0;
  let frame = 0;
  const move = (ev: PointerEvent) => {
    dx = ev.clientX - x0;
    dy = ev.clientY - y0;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      live(dx, dy);
    });
  };
  const end = (ev: PointerEvent, ok: boolean) => {
    if (ev.pointerId !== pointerId) return;
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', cancel);
    cancelAnimationFrame(frame);
    document.body.classList.remove(cursor);
    if (ok) commit(dx, dy);
    else live(0, 0);
  };
  const up = (ev: PointerEvent) => end(ev, true);
  const cancel = (ev: PointerEvent) => end(ev, false);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
}
