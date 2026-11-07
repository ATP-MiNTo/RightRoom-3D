import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { beginDrag, cancelActiveDrag } from './drag';

let frames = new Map<number, FrameRequestCallback>();
const flushFrames = () => {
  const pending = [...frames.values()];
  frames = new Map();
  pending.forEach((cb) => cb(0));
};

let el: HTMLElement;

function start(handlers: Partial<Parameters<typeof beginDrag>[2]> = {}, pointerId = 1) {
  const h = { live: vi.fn(), commit: vi.fn(), cancel: vi.fn(), ...handlers };
  el.setPointerCapture = vi.fn();
  el.releasePointerCapture = vi.fn();
  const e = { button: 0, pointerId, clientX: 100, clientY: 100, currentTarget: el };
  const abort = beginDrag(e as unknown as ReactPointerEvent<HTMLElement>, 'moving', h);
  return { ...h, abort };
}

const fire = (type: string, init: { pointerId?: number; x?: number; y?: number } = {}) => {
  const ev = new Event(type) as Event & { pointerId: number; clientX: number; clientY: number };
  ev.pointerId = init.pointerId ?? 1;
  ev.clientX = init.x ?? 0;
  ev.clientY = init.y ?? 0;
  el.dispatchEvent(ev);
};

beforeEach(() => {
  frames = new Map();
  let next = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++next, cb);
    return next;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  el = document.createElement('div');
  document.body.append(el);
});

afterEach(() => {
  cancelActiveDrag();
  vi.unstubAllGlobals();
  el.remove();
  document.body.className = '';
});

describe('beginDrag', () => {
  it('captures the pointer, throttles live to one call per frame and commits once with the final offset', () => {
    const d = start();
    expect(el.setPointerCapture).toHaveBeenCalledWith(1);
    expect(document.body).toHaveClass('moving');
    fire('pointermove', { x: 110, y: 120 });
    fire('pointermove', { x: 150, y: 90 });
    expect(d.live).not.toHaveBeenCalled();
    flushFrames();
    expect(d.live).toHaveBeenCalledTimes(1);
    expect(d.live).toHaveBeenLastCalledWith(50, -10);

    fire('pointermove', { x: 130, y: 140 });
    fire('pointerup', { x: 130, y: 140 });
    flushFrames();
    expect(d.live).toHaveBeenCalledTimes(1);
    expect(d.commit).toHaveBeenCalledTimes(1);
    expect(d.commit).toHaveBeenCalledWith(30, 40);
    expect(d.cancel).not.toHaveBeenCalled();
  });

  it('calls cancel and not commit when the pointer is cancelled or capture is lost', () => {
    const a = start();
    fire('pointermove', { x: 150, y: 150 });
    fire('pointercancel');
    expect(a.cancel).toHaveBeenCalledTimes(1);
    expect(a.commit).not.toHaveBeenCalled();
    fire('pointerup');
    expect(a.commit).not.toHaveBeenCalled();

    const b = start();
    fire('lostpointercapture');
    expect(b.cancel).toHaveBeenCalledTimes(1);
    expect(b.commit).not.toHaveBeenCalled();
  });

  it('ignores events from another pointer', () => {
    const d = start();
    fire('pointermove', { pointerId: 2, x: 200, y: 200 });
    fire('pointerup', { pointerId: 2, x: 200, y: 200 });
    fire('pointercancel', { pointerId: 2 });
    flushFrames();
    expect(d.live).not.toHaveBeenCalled();
    expect(d.commit).not.toHaveBeenCalled();
    expect(d.cancel).not.toHaveBeenCalled();
    expect(document.body).toHaveClass('moving');
    fire('pointermove', { x: 105, y: 100 });
    fire('pointerup', { x: 105, y: 100 });
    expect(d.commit).toHaveBeenCalledWith(5, 0);
  });

  it('ignores a press with another button', () => {
    el.setPointerCapture = vi.fn();
    const e = { button: 2, pointerId: 1, clientX: 0, clientY: 0, currentTarget: el };
    beginDrag(e as unknown as ReactPointerEvent<HTMLElement>, 'moving', {
      live: vi.fn(),
      commit: vi.fn(),
      cancel: vi.fn(),
    });
    expect(document.body).not.toHaveClass('moving');
    expect(cancelActiveDrag()).toBe(false);
  });

  it('cancelActiveDrag cancels the running drag once and reports whether there was one', () => {
    expect(cancelActiveDrag()).toBe(false);
    const d = start();
    fire('pointermove', { x: 150, y: 150 });
    expect(cancelActiveDrag()).toBe(true);
    expect(d.cancel).toHaveBeenCalledTimes(1);
    expect(d.commit).not.toHaveBeenCalled();
    expect(cancelActiveDrag()).toBe(false);
    flushFrames();
    expect(d.live).not.toHaveBeenCalled();
    fire('pointerup', { x: 150, y: 150 });
    expect(d.commit).not.toHaveBeenCalled();
  });

  it('removes the body class after a commit, a cancel and an abort', () => {
    start();
    fire('pointerup');
    expect(document.body).not.toHaveClass('moving');
    start();
    fire('pointercancel');
    expect(document.body).not.toHaveClass('moving');
    const d = start();
    expect(document.body).toHaveClass('moving');
    d.abort();
    expect(document.body).not.toHaveClass('moving');
    expect(d.cancel).toHaveBeenCalledTimes(1);
  });

  it('cancels the first drag when a second one starts', () => {
    const first = start();
    const second = start({}, 2);
    expect(first.cancel).toHaveBeenCalledTimes(1);
    fire('pointerup', { pointerId: 2 });
    expect(second.commit).toHaveBeenCalledTimes(1);
    expect(first.commit).not.toHaveBeenCalled();
  });
});
