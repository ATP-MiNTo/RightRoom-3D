import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A fresh guard and store, as after a reload. */
async function fresh() {
  vi.resetModules();
  const ui = await import('../store/uiStore');
  const guard = await import('./qualityGuard');
  return { ...ui, ...guard };
}

/** Feeds real frames `ms` apart from `start`, busy unless told otherwise. */
function frames(
  on: (t: number, busy: boolean) => void,
  start: number,
  ms: number,
  count: number,
  busy = true,
): number {
  let t = start;
  for (let i = 0; i < count; i++) {
    on(t, busy);
    t += ms;
  }
  return t - ms;
}

beforeEach(() => localStorage.clear());

describe('quality guard', () => {
  it('ignores frames while a screenshot pauses it, and not the interval around the pause', async () => {
    const { useUiStore, onRenderedFrame, pauseQualityGuard } = await fresh();
    const resume = pauseQualityGuard();
    frames(onRenderedFrame, 0, 60, 60);
    expect(useUiStore.getState().qualityCap).toBeNull();
    resume();
    resume(); // a second call does nothing
    // one slow frame right after the pause starts no window on its own
    onRenderedFrame(5000, true);
    onRenderedFrame(5900, true);
    expect(useUiStore.getState().qualityCap).toBeNull();
    // and the guard works again afterwards
    frames(onRenderedFrame, 6000, 60, 38);
    expect(useUiStore.getState().qualityCap).toBe(2);
  });

  it('lowers the level in use after 2 s of slow frames and shows the notice', async () => {
    const { useUiStore, selectQuality, onRenderedFrame, startQualityGuard } = await fresh();
    const stop = startQualityGuard();
    frames(onRenderedFrame, 0, 60, 38);
    expect(useUiStore.getState()).toMatchObject({ quality: 3, qualityCap: 2, guardNotice: 2 });
    expect(selectQuality(useUiStore.getState())).toBe(2);
    stop();
  });

  it('waits after a level change before measuring again', async () => {
    const { useUiStore, selectQuality, onRenderedFrame, startQualityGuard } = await fresh();
    const stop = startQualityGuard();
    let t = frames(onRenderedFrame, 0, 60, 35);
    expect(selectQuality(useUiStore.getState())).toBe(2);
    // the cooldown and the settle frames hold the next drop off for 3 s, then 2 s more is needed
    t = frames(onRenderedFrame, t + 60, 60, 80);
    expect(selectQuality(useUiStore.getState())).toBe(2);
    frames(onRenderedFrame, t + 60, 60, 20);
    expect(selectQuality(useUiStore.getState())).toBe(1);
    // at level 1 there is nothing left to lower
    frames(onRenderedFrame, t + 10_000, 60, 200);
    expect(selectQuality(useUiStore.getState())).toBe(1);
    stop();
  });

  it('a level chosen by the user restarts the cooldown', async () => {
    const { useUiStore, selectQuality, onRenderedFrame, startQualityGuard } = await fresh();
    const stop = startQualityGuard();
    let t = frames(onRenderedFrame, 0, 60, 20);
    useUiStore.getState().setQuality(4);
    // 2.2 s of slow frames right after the change are ignored
    t = frames(onRenderedFrame, t + 60, 60, 38);
    expect(selectQuality(useUiStore.getState())).toBe(4);
    frames(onRenderedFrame, t + 60, 60, 60);
    expect(selectQuality(useUiStore.getState())).toBe(3);
    stop();
  });

  it('does nothing once the user kept the higher level', async () => {
    const { useUiStore, selectQuality, onRenderedFrame } = await fresh();
    useUiStore.getState().keepQuality();
    frames(onRenderedFrame, 0, 100, 100);
    expect(selectQuality(useUiStore.getState())).toBe(3);
  });

  it('never drops for idle frames, however far apart within the gap limit', async () => {
    const { useUiStore, onRenderedFrame } = await fresh();
    frames(onRenderedFrame, 0, 60, 200, false);
    frames(onRenderedFrame, 20_000, 200, 100, false);
    expect(useUiStore.getState().qualityCap).toBeNull();
  });

  it('does not drop for fast frames or frames with gaps', async () => {
    const { useUiStore, onRenderedFrame } = await fresh();
    frames(onRenderedFrame, 0, 16, 500);
    for (let i = 0; i < 10; i++) frames(onRenderedFrame, 10_000 + i * 2000, 100, 10);
    expect(useUiStore.getState().qualityCap).toBeNull();
  });

  it('feeds frames on a fake clock and then ignores real ones', async () => {
    const { useUiStore, selectQuality, onRenderedFrame, feedFrames, startQualityGuard } =
      await fresh();
    const stop = startQualityGuard();
    feedFrames(60, 20);
    // a long gap on the fake clock: the next feed starts a new window
    feedFrames(60, 20);
    expect(useUiStore.getState().qualityCap).toBeNull();
    feedFrames(60, 38);
    expect(selectQuality(useUiStore.getState())).toBe(2);
    useUiStore.getState().setQuality(3);
    frames(onRenderedFrame, 0, 100, 200);
    expect(selectQuality(useUiStore.getState())).toBe(3);
    stop();
  });
});
