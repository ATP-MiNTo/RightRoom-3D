import { describe, expect, it } from 'vitest';
import { createFrameBusy } from './frameBusy';

/** A fake loop: a pending frame count and the callbacks queued for the next animation frame. */
function setup() {
  const loop = { frames: 0, queued: [] as (() => void)[] };
  const busy = createFrameBusy(
    () => loop.frames,
    (cb) => loop.queued.push(cb),
  );
  const tick = () => {
    const q = loop.queued.splice(0);
    for (const cb of q) cb();
  };
  return { loop, busy, tick };
}

describe('createFrameBusy', () => {
  it('is busy when the next frame was requested while this one rendered', () => {
    const { loop, busy } = setup();
    loop.frames = 1; // invalidate from inside useFrame: 2, counted down to 1 after the render
    busy.afterRender();
    expect(loop.queued).toHaveLength(0);
    expect(busy.take()).toBe(true);
    expect(busy.take()).toBe(false);
  });

  it('is busy when a request arrives by the next animation frame (a rAF loop or queued input)', () => {
    const { loop, busy, tick } = setup();
    loop.frames = 0;
    busy.afterRender();
    expect(loop.queued).toHaveLength(1);
    loop.frames = 1; // the walk controls' own rAF callback invalidates
    tick();
    expect(busy.take()).toBe(true);
  });

  it('is idle when the canvas waited for the request (a slow drag on a fast GPU)', () => {
    const { loop, busy, tick } = setup();
    busy.afterRender();
    tick(); // nothing pending at the next tick
    loop.frames = 1; // the pointer moves 60 ms later
    expect(busy.take()).toBe(false);
  });

  it('queues at most one probe at a time', () => {
    const { loop, busy, tick } = setup();
    busy.afterRender();
    busy.afterRender();
    expect(loop.queued).toHaveLength(1);
    tick();
    busy.afterRender();
    expect(loop.queued).toHaveLength(1);
  });
});
