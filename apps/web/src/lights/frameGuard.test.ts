import { describe, expect, it } from 'vitest';
import {
  FrameGuard,
  GUARD_COOLDOWN_MS,
  GUARD_GAP_MS,
  GUARD_LIMIT_MS,
  GUARD_SETTLE_FRAMES,
  GUARD_WINDOW_MS,
} from './frameGuard';

/**
 * Feeds `count` frames `ms` apart from `start`, busy unless told otherwise; returns the time of
 * each drop and the end time.
 */
function run(guard: FrameGuard, start: number, ms: number, count: number, busy = true) {
  const drops: number[] = [];
  let t = start;
  for (let i = 0; i < count; i++) {
    if (guard.frame(t, busy)) drops.push(t);
    t += ms;
  }
  return { drops, end: t - ms };
}

describe('FrameGuard', () => {
  it('uses the technical spec numbers', () => {
    expect(GUARD_LIMIT_MS).toBe(50);
    expect(GUARD_WINDOW_MS).toBe(2000);
    expect(GUARD_GAP_MS).toBe(250);
  });

  it('drops once 2 s of continuous frames average over 50 ms', () => {
    const g = new FrameGuard();
    // 60 ms frames: the 34th interval makes the window 2040 ms long
    const { drops } = run(g, 0, 60, 38);
    expect(drops).toEqual([34 * 60]);
  });

  it('never drops on idle intervals: frames driven by slow input on a fast GPU', () => {
    const g = new FrameGuard();
    // a slow orbit drag: a frame every 60 to 200 ms, each one waited for
    for (const ms of [60, 120, 200]) expect(run(g, 0, ms, 200, false).drops).toEqual([]);
    expect(g.span).toBe(0);
  });

  it('still drops a busy 60 ms stream after 2 s', () => {
    expect(run(new FrameGuard(), 0, 60, 38, true).drops).toEqual([34 * 60]);
  });

  it('ends the window on an idle interval, like a gap', () => {
    const g = new FrameGuard();
    const busy = run(g, 0, 60, 30);
    expect(g.span).toBe(29 * 60);
    expect(g.frame(busy.end + 60, false)).toBe(false);
    expect(g.span).toBe(0);
    // busy again: a fresh window needs a full 2 s
    const again = run(g, busy.end + 120, 60, 40);
    expect(again.drops).toEqual([busy.end + 120 + 33 * 60]);
  });

  it('counts an idle frame as a settle frame after a level change', () => {
    const g = new FrameGuard();
    g.frame(0, true);
    g.levelChanged();
    for (let i = 1; i <= GUARD_SETTLE_FRAMES; i++) g.frame(i * 10, false);
    expect(g.span).toBe(0);
  });

  it('does not drop before the window spans 2 s, however slow the frames', () => {
    const g = new FrameGuard();
    expect(run(g, 0, 200, 10).drops).toEqual([]);
    expect(g.span).toBe(1800);
    expect(g.mean).toBe(200);
  });

  it('does not drop at or under 50 ms a frame', () => {
    expect(run(new FrameGuard(), 0, 50, 200).drops).toEqual([]);
    expect(run(new FrameGuard(), 0, 16, 1000).drops).toEqual([]);
  });

  it('keeps a rolling window: fast frames before slow ones age out', () => {
    const g = new FrameGuard();
    const fast = run(g, 0, 16, 200);
    expect(fast.drops).toEqual([]);
    expect(g.span).toBeGreaterThanOrEqual(GUARD_WINDOW_MS);
    expect(g.span).toBeLessThan(GUARD_WINDOW_MS + 16);
    // slow frames take over the window within about 2 s
    const slow = run(g, fast.end + 80, 80, 40);
    expect(slow.drops).toHaveLength(1);
    expect(slow.drops[0]! - fast.end).toBeLessThanOrEqual(GUARD_WINDOW_MS + 80);
  });

  it('does not count a gap: frames rendered on demand with pauses never drop', () => {
    const g = new FrameGuard();
    let t = 0;
    for (let burst = 0; burst < 20; burst++) {
      expect(run(g, t, 100, 15).drops).toEqual([]);
      t += 15 * 100 + GUARD_GAP_MS + 1;
    }
    expect(g.mean).toBe(100);
    expect(g.span).toBe(1400);
  });

  it('ends the window on a gap and starts measuring again after it', () => {
    const g = new FrameGuard();
    run(g, 0, 60, 30);
    expect(g.span).toBe(29 * 60);
    g.frame(29 * 60 + 1000, true);
    expect(g.span).toBe(0);
    expect(g.mean).toBe(0);
  });

  it('treats a clock going backwards as a gap', () => {
    const g = new FrameGuard();
    run(g, 1000, 60, 10);
    expect(g.frame(10, true)).toBe(false);
    expect(g.span).toBe(0);
  });

  it('ignores frames for the cooldown after a drop, then can drop again', () => {
    const g = new FrameGuard();
    const first = run(g, 0, 60, 35);
    expect(first.drops).toEqual([first.end]);
    // every frame before the cooldown ends is ignored
    const quiet = Math.floor((GUARD_COOLDOWN_MS - 1) / 60);
    const during = run(g, first.end + 60, 60, quiet);
    expect(during.drops).toEqual([]);
    expect(g.span).toBe(0);
    const after = run(g, during.end + 60, 60, 40);
    expect(after.drops).toEqual([first.end + GUARD_COOLDOWN_MS + 33 * 60]);
  });

  it('ignores the first frames and a cooldown after a level change', () => {
    const g = new FrameGuard();
    run(g, 0, 60, 20);
    g.levelChanged();
    expect(g.span).toBe(0);
    // the first frame after the change starts the cooldown, and the settle frames are skipped
    const start = 20 * 60;
    const settle = run(g, start, 500, 1 + GUARD_SETTLE_FRAMES);
    expect(settle.drops).toEqual([]);
    const r = run(g, settle.end + 60, 60, 120);
    expect(r.drops).toEqual([start + GUARD_COOLDOWN_MS + 33 * 60]);
  });

  it('skips the settle frames even when they come right away', () => {
    const g = new FrameGuard();
    g.frame(0, true);
    g.levelChanged();
    for (let i = 1; i <= GUARD_SETTLE_FRAMES; i++) g.frame(i * 10, true);
    expect(g.span).toBe(0);
  });

  it('forgets everything on reset', () => {
    const g = new FrameGuard();
    run(g, 0, 60, 30);
    g.levelChanged();
    g.reset();
    expect(g.span).toBe(0);
    expect(run(g, 0, 60, 35).drops).toEqual([34 * 60]);
  });

  it('keeps at most a fixed number of frame times without losing the mean', () => {
    const g = new FrameGuard();
    // 1 ms frames: far more frames than fit in 2 s of the buffer
    expect(run(g, 0, 1, 5000).drops).toEqual([]);
    expect(g.mean).toBe(1);
    expect(g.span).toBeLessThan(GUARD_WINDOW_MS);
  });
});
