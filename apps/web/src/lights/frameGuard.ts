/** Mean frame time, in ms, above which the guard lowers the quality level. */
export const GUARD_LIMIT_MS = 50;
/** How long, in ms, frames must render continuously before their mean counts. */
export const GUARD_WINDOW_MS = 2000;
/** A gap longer than this between two frames ends a measuring window (the canvas renders on demand). */
export const GUARD_GAP_MS = 250;
/** After a level change, frames are ignored for this long, in ms. */
export const GUARD_COOLDOWN_MS = 3000;
/** After a level change, this many frames are also ignored (shaders recompile on the first ones). */
export const GUARD_SETTLE_FRAMES = 3;
/** The most frame times kept; more frames than this in one window are far below the limit. */
const CAPACITY = 256;

/**
 * Watches the time between rendered frames and says when the view is too slow. Only a busy
 * interval counts: one where the next frame was already requested when the previous one ended, so
 * the renderer, not the input, set the pace. An idle interval (the canvas waited for a request) ends
 * the window like a gap. It keeps a rolling window of the latest `GUARD_WINDOW_MS` of busy
 * rendering; once the window is that long and its mean frame time is over `GUARD_LIMIT_MS`, `frame`
 * returns true and the guard starts a cooldown. It allocates nothing per frame.
 */
export class FrameGuard {
  private readonly times = new Float64Array(CAPACITY);
  private head = 0;
  private count = 0;
  private sum = 0;
  private last = -1;
  private settle = 0;
  private cooldownFrom = false;
  private quietUntil = -Infinity;

  /** Forgets the window, as after a gap. */
  private clear(): void {
    this.head = 0;
    this.count = 0;
    this.sum = 0;
  }

  /** The level changed: ignore the next frames and start a cooldown from the next frame's time. */
  levelChanged(): void {
    this.clear();
    this.settle = GUARD_SETTLE_FRAMES;
    this.cooldownFrom = true;
  }

  /**
   * Forgets the window and the last frame time but keeps a cooldown, so the interval around a
   * pause (a screenshot render) never counts as a slow frame.
   */
  restart(): void {
    this.clear();
    this.last = -1;
  }

  /** Forgets everything, including the last frame time. */
  reset(): void {
    this.clear();
    this.last = -1;
    this.settle = 0;
    this.cooldownFrom = false;
    this.quietUntil = -Infinity;
  }

  /** The mean frame time of the current window in ms, or 0 while it is empty. */
  get mean(): number {
    return this.count ? this.sum / this.count : 0;
  }

  /** How much continuous rendering the current window spans, in ms. */
  get span(): number {
    return this.sum;
  }

  /**
   * Records a rendered frame at `now` (ms); `busy` says whether it was already requested when the
   * previous frame ended. Returns true when the level should drop one step.
   */
  frame(now: number, busy: boolean): boolean {
    const last = this.last;
    this.last = now;
    if (this.cooldownFrom) {
      this.cooldownFrom = false;
      this.quietUntil = now + GUARD_COOLDOWN_MS;
    }
    if (last < 0) return false;
    if (this.settle > 0) {
      this.settle--;
      return false;
    }
    const dt = now - last;
    if (!busy || dt > GUARD_GAP_MS || dt < 0) {
      this.clear();
      return false;
    }
    if (now < this.quietUntil) return false;
    if (this.count === CAPACITY) {
      this.sum -= this.times[this.head]!;
      this.head = (this.head + 1) % CAPACITY;
      this.count--;
    }
    this.times[(this.head + this.count) % CAPACITY] = dt;
    this.count++;
    this.sum += dt;
    // keep the window as short as possible while it still spans the whole period
    while (this.count > 1 && this.sum - this.times[this.head]! >= GUARD_WINDOW_MS) {
      this.sum -= this.times[this.head]!;
      this.head = (this.head + 1) % CAPACITY;
      this.count--;
    }
    if (this.sum >= GUARD_WINDOW_MS && this.sum / this.count > GUARD_LIMIT_MS) {
      this.levelChanged();
      this.quietUntil = now + GUARD_COOLDOWN_MS;
      this.cooldownFrom = false;
      return true;
    }
    return false;
  }
}
