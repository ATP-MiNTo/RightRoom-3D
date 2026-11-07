import type { PointerEvent as ReactPointerEvent } from 'react';

export type DragCursor = 'moving' | 'resizing-corner' | 'resizing-col' | 'resizing-row';

export interface DragHandlers {
  /** Called at most once per animation frame with the pointer's offset from where the drag began. */
  live: (dx: number, dy: number) => void;
  /** Called once on release, with the final offset (not the last live one). */
  commit: (dx: number, dy: number) => void;
  /** Called instead of `commit` when the drag is abandoned: Escape, pointer cancel, lost capture. */
  cancel: () => void;
}

let active: (() => void) | null = null;

/** Abandons the drag in progress, if any. Returns true when there was one. */
export function cancelActiveDrag(): boolean {
  if (!active) return false;
  active();
  return true;
}

/**
 * Starts a pointer drag on the event's element with pointer capture: live updates once per frame,
 * then one `commit` on release or one `cancel`. Only events of the starting pointer count. A body
 * class sets the cursor and stops text selection. Only one drag runs at a time; starting another
 * cancels the first. Returns a function that cancels this drag if it is still running.
 */
export function beginDrag(
  e: ReactPointerEvent<HTMLElement>,
  cursor: DragCursor,
  { live, commit, cancel }: DragHandlers,
): () => void {
  if (e.button !== 0) return () => undefined;
  cancelActiveDrag();
  const el = e.currentTarget;
  const { pointerId, clientX: x0, clientY: y0 } = e;
  el.setPointerCapture?.(pointerId);
  document.body.classList.add(cursor);
  let dx = 0;
  let dy = 0;
  let frame = 0;

  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    dx = ev.clientX - x0;
    dy = ev.clientY - y0;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      live(dx, dy);
    });
  };
  const stop = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', abandon);
    el.removeEventListener('lostpointercapture', abandon);
    cancelAnimationFrame(frame);
    document.body.classList.remove(cursor);
    if (active === abort) active = null;
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    stop();
    commit(dx, dy);
  };
  const abandon = (ev?: PointerEvent) => {
    if (ev && ev.pointerId !== pointerId) return;
    stop();
    try {
      el.releasePointerCapture?.(pointerId);
    } catch {
      // the pointer is already gone
    }
    cancel();
  };
  const abort = () => abandon();

  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', abandon);
  el.addEventListener('lostpointercapture', abandon);
  active = abort;
  return () => {
    if (active === abort) abort();
  };
}
