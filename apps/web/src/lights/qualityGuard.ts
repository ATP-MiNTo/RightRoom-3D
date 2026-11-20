import { selectQuality, useUiStore } from '../store/uiStore';
import { FrameGuard } from './frameGuard';

/** The session's one frame guard, fed by the 3D view's rendered frames. */
const guard = new FrameGuard();

/**
 * In the e2e build the guard ignores real frames, which software rendering makes slow, so the
 * suite keeps the level it sets; the test hook feeds frames on a fake clock instead.
 */
let manual = import.meta.env.VITE_E2E === '1';
let fakeNow = 0;
/** Open pauses (screenshot captures); frames are ignored while any is open. */
let paused = 0;

function feed(now: number, busy: boolean): void {
  const s = useUiStore.getState();
  if (s.guardOff || selectQuality(s) <= 1) return;
  if (guard.frame(now, busy)) s.lowerQuality();
}

/**
 * Called once per rendered frame with the frame's time in ms and whether it was already requested
 * when the previous frame ended (see `createFrameBusy`).
 */
export function onRenderedFrame(now: number, busy: boolean): void {
  if (!manual && paused === 0) feed(now, busy);
}

/**
 * Stops real frames reaching the guard, for a screenshot render that resizes the canvas and takes
 * far longer than a normal frame. The returned function ends the pause (once) and restarts the
 * guard's window, so the long interval is never measured.
 */
export function pauseQualityGuard(): () => void {
  paused++;
  let open = true;
  return () => {
    if (!open) return;
    open = false;
    paused--;
    guard.restart();
  };
}

/**
 * Tells the guard about every change of the level in use, so it ignores the frames that
 * recompile shaders. Returns the unsubscribe function.
 */
export function startQualityGuard(): () => void {
  return useUiStore.subscribe((s, prev) => {
    if (selectQuality(s) !== selectQuality(prev)) guard.levelChanged();
  });
}

/**
 * Test only: feeds `count` busy frames `ms` apart on a fake clock, after a gap that ends any
 * window, and from then on ignores real frames.
 */
export function feedFrames(ms: number, count: number): void {
  manual = true;
  fakeNow += 1000;
  for (let i = 0; i < count; i++) {
    feed(fakeNow, true);
    fakeNow += ms;
  }
  fakeNow -= ms;
}
