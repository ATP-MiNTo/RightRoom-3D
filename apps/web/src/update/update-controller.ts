import { isCheckDue, nextCheckAfter } from './check-schedule';
import type { UpdateClient, UpdateEntry, UpdateSnapshot } from './update-client';
import { loadCheckedAt, saveCheckedAt, useUpdate } from './update-store';

/** After an automatic check that failed, the next try waits at least this long. */
export const RETRY_AFTER_MS = 30 * 60 * 1000;
/** How often the state is read while a download or an install runs. */
export const POLL_MS = 1000;
/** How long the pill shows "Up to date" or "Couldn't check" after a manual check. */
export const FLASH_MS = 3000;
/** Seconds between a finished download and the install it starts. */
export const COUNTDOWN_FROM = 5;
/** The weight of the newest speed sample in the moving average. */
const SPEED_WEIGHT = 0.4;
/** Fewer milliseconds between two polls than this give no new speed sample. */
const MIN_SAMPLE_MS = 200;
/** After "Update on next start" from a ready update, the state is read this many more times. */
const DEFER_READS = 5;

const FAILED = 'The update did not finish. Try again.';
const NOT_STARTED = 'The update could not start.';
export const NOT_SAVED = 'Your latest changes could not be saved, so the update did not start.';

function sameEntries(a: readonly UpdateEntry[], b: readonly UpdateEntry[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (x?.version !== y?.version || x?.date !== y?.date) return false;
    if (!x || !y) return false;
    if (x.groups.length !== y.groups.length) return false;
    for (let g = 0; g < x.groups.length; g += 1) {
      const gx = x.groups[g];
      const gy = y.groups[g];
      if (gx?.title !== gy?.title || gx?.items.length !== gy?.items.length) return false;
      if (!gx || !gy) return false;
      for (let n = 0; n < gx.items.length; n += 1) {
        if (gx.items[n] !== gy.items[n]) return false;
      }
    }
  }
  return true;
}

/**
 * Drives the desktop app's updater from the page. The automatic check honours "Check for updates
 * daily" and is due at 03:00 local time (see `check-schedule.ts`): one timer waits for the next
 * 03:00, and a missed check runs at start. While a download or an install runs the state is read
 * every second, chained, paused while the window is hidden. A download the person started ends in a
 * 5 s countdown; the install saves the project first and does not start if that fails.
 */
export class UpdateController {
  private known: 'unknown' | 'yes' | 'no' = 'unknown';
  private timer = 0;
  private pollTimer = 0;
  private pollBusy = false;
  private flashTimer = 0;
  private countdownTimer = 0;
  private busy = false;
  private lastCheckAt: number | null = null;
  /** After a failed automatic check: no new automatic try before this time. */
  private retryAt = 0;
  private started = false;
  private unsubscribe: (() => void) | null = null;
  /** Versions whose dialog already opened by itself in this page session. */
  private readonly autoShown = new Set<string>();
  private whatsNewTaken = false;
  private lastDone = -1;
  private lastAt = 0;
  private deferReads = 0;
  /** Raised to drop an install whose save is still running. */
  private attempt = 0;
  private readonly onVisibility = (): void => {
    if (document.visibilityState !== 'visible') return;
    // The computer may have slept, or its clock or time zone changed: wait for the right 03:00.
    this.arm();
    this.run();
    this.pollSoon();
  };

  /** `save` writes the pending edits and answers false when they could not be saved. */
  constructor(
    private readonly client: UpdateClient,
    private readonly save: () => Promise<boolean>,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    document.addEventListener('visibilitychange', this.onVisibility);
    this.unsubscribe = useUpdate.subscribe((s, prev) => {
      if (s.checkDaily === prev.checkDaily) return;
      if (s.checkDaily) {
        this.arm();
        this.run();
      } else {
        window.clearTimeout(this.timer);
        this.timer = 0;
      }
    });
    this.lastCheckAt = loadCheckedAt();
    this.arm();
    // With the setting off or no check due, one read of the state tells whether updates exist here.
    this.run();
    if (!this.busy) void this.sync();
  }

  /** Clears the timers and listeners and drops a waiting install. */
  dispose(): void {
    this.started = false;
    this.cancelCountdown();
    window.clearTimeout(this.timer);
    window.clearTimeout(this.pollTimer);
    window.clearTimeout(this.flashTimer);
    this.timer = 0;
    this.pollTimer = 0;
    this.flashTimer = 0;
    useUpdate.setState({ flash: 'none' });
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** A manual check (the pill): runs even when the daily check is off. */
  checkNow(): void {
    if (!this.started || this.busy || this.known === 'no') return;
    const { state } = useUpdate.getState();
    if (state !== 'idle' && state !== 'none' && state !== 'error') return;
    this.busy = true;
    void this.check(true);
  }

  /** "Update now" on an available update. */
  download(): void {
    if (useUpdate.getState().state !== 'available') return;
    this.showDownload('now');
    void this.client.download().then((started) => {
      if (started) this.pollSoon();
      else this.notStarted();
    });
  }

  /** "Update on next start". */
  defer(): void {
    const { state: before, saving } = useUpdate.getState();
    if ((before !== 'available' && before !== 'ready') || saving) return;
    this.stopCountdown();
    if (before === 'available') this.showDownload('next');
    else useUpdate.setState({ message: '' });
    void this.client.defer().then((started) => {
      if (!started) {
        this.notStarted();
        return;
      }
      // A ready update is written to disk a moment later: read the state a few times.
      if (before === 'ready') this.deferReads = DEFER_READS;
      this.pollSoon();
    });
  }

  /**
   * Installs a ready or deferred update and restarts. The latest changes are saved first; when
   * that fails, or the countdown is cancelled meanwhile, nothing is installed.
   */
  install(): void {
    const { state, saving } = useUpdate.getState();
    if ((state !== 'ready' && state !== 'deferred') || saving) return;
    this.clearCountdownTimer();
    useUpdate.setState({ saving: true, message: '' });
    const attempt = ++this.attempt;
    void this.save()
      .catch(() => false)
      .then((saved) => {
        if (attempt !== this.attempt) return;
        const now = useUpdate.getState().state;
        const still = now === 'ready' || now === 'deferred';
        useUpdate.setState({ saving: false, countdown: null });
        if (!still) return;
        if (!saved) {
          useUpdate.setState({ message: NOT_SAVED });
          return;
        }
        useUpdate.setState({ state: 'installing' });
        void this.client.install().then((started) => {
          if (started) this.pollSoon();
          else this.notStarted();
        });
      });
  }

  /** "Update now" on a ready update: a short countdown, then the install. */
  startCountdown(): void {
    const s = useUpdate.getState();
    if (s.state !== 'ready' || !s.installable || s.saving || this.countdownTimer !== 0) return;
    useUpdate.setState({ countdown: COUNTDOWN_FROM, message: '' });
    this.countdownTimer = window.setInterval(() => {
      const left = (useUpdate.getState().countdown ?? 0) - 1;
      if (left > 0) useUpdate.setState({ countdown: left });
      else this.install();
    }, 1000);
  }

  cancelCountdown(): void {
    this.stopCountdown();
  }

  /** The what's-new dialog was shown and closed. */
  seen(): void {
    if (useUpdate.getState().whatsNew === null) return;
    useUpdate.setState({ whatsNew: null });
    void this.client.seen();
  }

  private showDownload(mode: 'now' | 'next'): void {
    useUpdate.setState({
      state: 'downloading',
      mode,
      progress: { done: 0, total: null },
      speed: 0,
      message: '',
    });
    this.resetSpeed();
  }

  private clearCountdownTimer(): void {
    if (this.countdownTimer === 0) return;
    window.clearInterval(this.countdownTimer);
    this.countdownTimer = 0;
  }

  private stopCountdown(): void {
    this.attempt += 1;
    this.clearCountdownTimer();
    useUpdate.setState({ countdown: null, saving: false });
  }

  /** A start was refused or never answered: say so and read the real state. */
  private notStarted(): void {
    useUpdate.setState({ message: NOT_STARTED });
    void this.sync().finally(() => {
      this.pollSoon();
    });
  }

  /** The one wait, until the next 03:00 local time. Re-armed after it fires and when the tab shows. */
  private arm(): void {
    window.clearTimeout(this.timer);
    this.timer = 0;
    if (!this.started || this.known === 'no' || !useUpdate.getState().checkDaily) {
      return;
    }
    const target = nextCheckAfter(Date.now());
    this.timer = window.setTimeout(
      () => {
        this.timer = 0;
        this.arm();
        // A timer may fire a few milliseconds early; the slot it waited for has come.
        this.run(Math.max(Date.now(), target));
      },
      Math.max(0, target - Date.now()),
    );
  }

  /** Runs the automatic check when it is due, the setting is on, the tab shows and none is running. */
  private run(now: number = Date.now()): void {
    if (!this.started || this.busy || this.known === 'no') return;
    if (document.visibilityState !== 'visible') return;
    if (now < this.retryAt || !isCheckDue(this.lastCheckAt, now)) return;
    const s = useUpdate.getState();
    if (!s.checkDaily) return;
    // A download, a saved update or an install owns the state; the app would not look anyway.
    if (['downloading', 'ready', 'deferred', 'installing'].includes(s.state)) return;
    this.busy = true;
    void this.check(false);
  }

  private async check(manual: boolean): Promise<void> {
    const before = useUpdate.getState().state;
    const quiet = before === 'idle' || before === 'none' || before === 'error';
    if (quiet) useUpdate.setState({ state: 'checking' });
    if (manual) this.setFlash('none');
    try {
      const snapshot = await this.client.check();
      if (snapshot === null && quiet) useUpdate.setState({ state: 'error' });
      this.apply(snapshot, true);
      this.record(snapshot !== null && snapshot.state !== 'error', manual);
      if (manual) {
        const after = useUpdate.getState().state;
        if (after === 'none') this.setFlash('uptodate');
        else if (after === 'error') this.setFlash('failed');
      }
    } finally {
      this.busy = false;
    }
  }

  /**
   * Keeps the time of a check that reached an answer. A failed one is retried at the next start or
   * 03:00, after a pause.
   */
  private record(answered: boolean, manual: boolean): void {
    const now = Date.now();
    if (answered) {
      this.lastCheckAt = now;
      saveCheckedAt(now);
    } else if (!manual) {
      this.retryAt = now + RETRY_AFTER_MS;
    }
  }

  private setFlash(flash: 'none' | 'uptodate' | 'failed'): void {
    window.clearTimeout(this.flashTimer);
    this.flashTimer = 0;
    useUpdate.setState({ flash });
    if (flash === 'none') return;
    this.flashTimer = window.setTimeout(() => {
      this.flashTimer = 0;
      useUpdate.setState({ flash: 'none' });
    }, FLASH_MS);
  }

  /** One state read, for the first look, the polls and after a refused start. */
  private async sync(): Promise<void> {
    this.apply(await this.client.state(), false);
  }

  private resetSpeed(): void {
    this.lastDone = -1;
    this.lastAt = 0;
  }

  /** The speed after a poll: a moving average of the bytes since the last sample. */
  private speedAfter(done: number, previous: number): number {
    const now = performance.now();
    if (this.lastDone < 0) {
      this.lastDone = done;
      this.lastAt = now;
      return previous;
    }
    const ms = now - this.lastAt;
    if (ms < MIN_SAMPLE_MS) return previous;
    const sample = Math.max(0, done - this.lastDone) / (ms / 1000);
    this.lastDone = done;
    this.lastAt = now;
    return previous > 0 ? previous + (sample - previous) * SPEED_WEIGHT : sample;
  }

  private apply(snapshot: UpdateSnapshot | null, fromCheck: boolean): void {
    if (snapshot === null || !this.started) return;
    if (!snapshot.supported) {
      this.known = 'no';
      window.clearTimeout(this.timer);
      window.clearTimeout(this.pollTimer);
      this.timer = 0;
      this.pollTimer = 0;
      this.stopCountdown();
      useUpdate.setState({
        supported: false,
        installable: false,
        state: 'idle',
        latest: null,
        entries: [],
        mode: null,
        progress: null,
        speed: 0,
        dialogOpen: false,
      });
      return;
    }
    this.known = 'yes';
    const previous = useUpdate.getState();
    const state = snapshot.state;

    // A download or an install that went back a step did not finish. Starting one clears it.
    let message = previous.message;
    if (state === 'downloading' || state === 'installing') {
      message = '';
    } else if (
      (previous.state === 'installing' &&
        (state === 'ready' || state === 'deferred' || state === 'available')) ||
      (previous.state === 'downloading' && state === 'available')
    ) {
      message = FAILED;
    }

    let speed = 0;
    if (state === 'downloading' && snapshot.progress) {
      speed = this.speedAfter(snapshot.progress.done, previous.speed);
    } else {
      this.resetSpeed();
    }
    const old = previous.progress;
    const progress =
      old?.done === snapshot.progress?.done && old?.total === snapshot.progress?.total
        ? old
        : snapshot.progress;

    useUpdate.setState({
      supported: true,
      installable: snapshot.installable,
      state,
      latest: snapshot.latest,
      // The same notes keep the same array, so the dialog does not rebuild them on every poll.
      entries: sameEntries(previous.entries, snapshot.entries)
        ? previous.entries
        : snapshot.entries,
      mode: snapshot.mode,
      progress,
      speed,
      message,
    });

    if (state !== 'ready') this.stopCountdownIfRunning();
    if (snapshot.whatsNew && !this.whatsNewTaken) {
      this.whatsNewTaken = true;
      useUpdate.setState({ whatsNew: snapshot.whatsNew });
    }
    // The download the person started finished: show it and count down to the install.
    if (
      previous.state === 'downloading' &&
      state === 'ready' &&
      snapshot.mode === 'now' &&
      snapshot.installable
    ) {
      this.startCountdown();
      useUpdate.setState({ dialogOpen: true });
    }
    // A newly found version opens the dialog by itself, once per version and page session.
    if (fromCheck && state === 'available' && snapshot.latest !== null) {
      if (!this.autoShown.has(snapshot.latest)) {
        this.autoShown.add(snapshot.latest);
        useUpdate.setState({ dialogOpen: true });
      }
    }
    this.pollSoon();
  }

  private stopCountdownIfRunning(): void {
    // a deferred install waiting on its save has no countdown to stop
    if (this.countdownTimer !== 0 || useUpdate.getState().countdown !== null) this.stopCountdown();
  }

  private needsPoll(): boolean {
    const { state } = useUpdate.getState();
    return state === 'downloading' || state === 'installing' || this.deferReads > 0;
  }

  /** Starts the next read when one is needed and none waits. One at a time, chained. */
  private pollSoon(): void {
    if (this.pollTimer !== 0 || this.pollBusy || !this.started) return;
    if (document.visibilityState !== 'visible' || !this.needsPoll()) return;
    this.pollTimer = window.setTimeout(() => {
      this.pollTimer = 0;
      if (this.deferReads > 0) this.deferReads -= 1;
      this.pollBusy = true;
      void this.sync().finally(() => {
        this.pollBusy = false;
        this.pollSoon();
      });
    }, POLL_MS);
  }
}
