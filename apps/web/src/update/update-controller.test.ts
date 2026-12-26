import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTRY, fakeApp, snapshot } from '../test/updateFakes';
import { createUpdateClient } from './update-client';
import {
  COUNTDOWN_FROM,
  FLASH_MS,
  NOT_SAVED,
  POLL_MS,
  RETRY_AFTER_MS,
  UpdateController,
} from './update-controller';
import { CHECKED_AT_KEY, initialUpdateState, useUpdate } from './update-store';

let app: ReturnType<typeof fakeApp>;
let save: ReturnType<typeof vi.fn<() => Promise<boolean>>>;
let controller: UpdateController;

const available = snapshot({ state: 'available', latest: '0.6.0', entries: [ENTRY] });
const downloading = (done: number) =>
  snapshot({
    state: 'downloading',
    latest: '0.6.0',
    mode: 'now',
    progress: { done, total: 4_000_000 },
  });
const ready = snapshot({ state: 'ready', latest: '0.6.0', mode: 'now' });
const state = () => useUpdate.getState();
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 5, 10, 12).getTime() });
  localStorage.clear();
  useUpdate.setState(initialUpdateState());
  app = fakeApp();
  save = vi.fn(async () => true);
  controller = new UpdateController(createUpdateClient(app.invoke), save);
});
afterEach(() => {
  controller.dispose();
  vi.useRealTimers();
});

/** Starts with an update on offer and takes it through the download to the countdown. */
async function toCountdown() {
  app.replies.update_check = available;
  controller.start();
  await tick();
  app.replies.update_state = downloading(1_000_000);
  controller.download();
  await tick(POLL_MS);
  app.replies.update_state = ready;
  await tick(POLL_MS);
  expect(state().countdown).toBe(COUNTDOWN_FROM);
}

describe('checking', () => {
  it('checks at start when due, keeps the time and opens the dialog for a new version', async () => {
    app.replies.update_check = available;
    controller.start();
    await tick();
    expect(app.count('update_check')).toBe(1);
    expect(state()).toMatchObject({ state: 'available', dialogOpen: true, supported: true });
    expect(Number(localStorage.getItem(CHECKED_AT_KEY))).toBe(Date.now());
  });

  it('only reads the state when no check is due, and checks at the next 03:00', async () => {
    localStorage.setItem(CHECKED_AT_KEY, String(Date.now() - 1000));
    controller.start();
    await tick();
    expect(app.count('update_check')).toBe(0);
    expect(app.count('update_state')).toBe(1);
    await tick(15 * 60 * 60 * 1000);
    expect(app.count('update_check')).toBe(1);
  });

  it('does not check by itself with the daily check off, until it is turned on', async () => {
    state().setCheckDaily(false);
    controller.start();
    await tick(48 * 60 * 60 * 1000);
    expect(app.count('update_check')).toBe(0);
    state().setCheckDaily(true);
    await tick();
    expect(app.count('update_check')).toBe(1);
  });

  it('flashes the result of a manual check for 3 s', async () => {
    state().setCheckDaily(false);
    controller.start();
    await tick();
    controller.checkNow();
    controller.checkNow();
    expect(state().state).toBe('checking');
    await tick();
    expect(app.count('update_check')).toBe(1);
    expect(state().flash).toBe('uptodate');
    await tick(FLASH_MS);
    expect(state().flash).toBe('none');
    app.replies.update_check = null;
    controller.checkNow();
    await tick();
    expect(state()).toMatchObject({ state: 'error', flash: 'failed' });
  });

  it('waits before it tries a failed automatic check again', async () => {
    app.replies.update_check = null;
    controller.start();
    await tick();
    state().setCheckDaily(false);
    state().setCheckDaily(true);
    await tick();
    expect(app.count('update_check')).toBe(1);
    await tick(RETRY_AFTER_MS);
    state().setCheckDaily(false);
    state().setCheckDaily(true);
    await tick();
    expect(app.count('update_check')).toBe(2);
  });

  it('asks nothing more of a build that cannot update', async () => {
    app.replies.update_check = { supported: false };
    app.replies.update_state = { supported: false };
    controller.start();
    await tick();
    controller.checkNow();
    await tick(48 * 60 * 60 * 1000);
    expect(state().supported).toBe(false);
    expect(app.count('update_check')).toBe(1);
  });
});

describe('download and install', () => {
  it('polls the download, counts down, saves and then installs', async () => {
    await toCountdown();
    expect(state().dialogOpen).toBe(true);
    await tick((COUNTDOWN_FROM - 1) * 1000);
    expect(state().countdown).toBe(1);
    expect(app.count('update_install')).toBe(0);
    app.replies.update_state = snapshot({ state: 'installing', latest: '0.6.0', mode: 'now' });
    await tick(1000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(app.count('update_install')).toBe(1);
    expect(state()).toMatchObject({ state: 'installing', countdown: null });
  });

  it('measures the download speed', async () => {
    app.replies.update_check = available;
    controller.start();
    await tick();
    app.replies.update_state = downloading(1_000_000);
    controller.download();
    await tick(POLL_MS);
    app.replies.update_state = downloading(3_000_000);
    await tick(POLL_MS);
    expect(state().speed).toBe(2_000_000);
  });

  it('keeps the update when the countdown is cancelled', async () => {
    await toCountdown();
    controller.cancelCountdown();
    await tick(10_000);
    expect(app.count('update_install')).toBe(0);
    expect(state()).toMatchObject({ state: 'ready', countdown: null });
  });

  it('does not install when the changes could not be saved', async () => {
    save.mockResolvedValue(false);
    await toCountdown();
    await tick(COUNTDOWN_FROM * 1000);
    expect(app.count('update_install')).toBe(0);
    expect(state()).toMatchObject({ state: 'ready', countdown: null, message: NOT_SAVED });
  });

  it('saves and installs once, however often it is asked', async () => {
    let done: (ok: boolean) => void = () => {};
    save.mockImplementation(() => new Promise((resolve) => (done = resolve)));
    localStorage.setItem(CHECKED_AT_KEY, String(Date.now()));
    app.replies.update_state = snapshot({ state: 'deferred', latest: '0.6.0', mode: 'next' });
    controller.start();
    await tick();
    controller.install();
    controller.install();
    expect(save).toHaveBeenCalledTimes(1);
    expect(app.count('update_install')).toBe(0);
    done(true);
    await tick();
    expect(app.count('update_install')).toBe(1);
  });

  it('lets Cancel win over a save that is still running', async () => {
    let done: (ok: boolean) => void = () => {};
    save.mockImplementation(() => new Promise((resolve) => (done = resolve)));
    await toCountdown();
    await tick(COUNTDOWN_FROM * 1000);
    expect(state()).toMatchObject({ saving: true, countdown: 1 });
    controller.cancelCountdown();
    done(true);
    await tick();
    expect(app.count('update_install')).toBe(0);
    expect(state()).toMatchObject({ state: 'ready', saving: false, countdown: null });
  });

  it('says when the download did not finish, or could not start', async () => {
    app.replies.update_check = available;
    controller.start();
    await tick();
    app.replies.update_state = available;
    controller.download();
    await tick(POLL_MS);
    expect(state().message).toBe('The update did not finish. Try again.');
    app.replies.update_state = ready;
    app.replies.update_defer = false;
    useUpdate.setState({ state: 'ready', message: '' });
    controller.defer();
    await tick();
    expect(state().message).toBe('The update could not start.');
  });

  it('never has two state reads in flight', async () => {
    app.replies.update_check = available;
    controller.start();
    await tick();
    const reads = app.count('update_state');
    app.invoke.mockImplementation(async (command) =>
      command === 'update_state' ? new Promise(() => {}) : true,
    );
    controller.download();
    await tick(10 * POLL_MS);
    expect(app.count('update_state')).toBe(reads + 1);
  });

  it("shows what's new once and clears it when seen", async () => {
    app.replies.update_state = snapshot({ whatsNew: { from: '0.5.0', entries: [ENTRY] } });
    localStorage.setItem(CHECKED_AT_KEY, String(Date.now()));
    controller.start();
    await tick();
    expect(state().whatsNew?.from).toBe('0.5.0');
    controller.seen();
    expect(state().whatsNew).toBeNull();
    expect(app.count('update_seen')).toBe(1);
  });
});
