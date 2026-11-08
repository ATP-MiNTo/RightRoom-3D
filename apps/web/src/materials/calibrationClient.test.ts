import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultCalibration } from '@rp/schema';
import type { CalibrationResponse } from '../workers/calibrationProtocol';

vi.mock('./imageCodec', () => ({
  MAX_PHOTO_SIDE: 4096,
  decodeToRgba: vi.fn(async (_b: ArrayBuffer, max: number) => {
    const w = Math.min(64, max);
    return { width: w, height: w, data: new Uint8ClampedArray(w * w * 4).fill(200) };
  }),
  encodeWebp: vi.fn(async () => new Blob(['webp'], { type: 'image/webp' })),
}));

import { createCalibrationEngine } from './calibrationClient';

const settings = createDefaultCalibration();
const size = { w: 600, h: 600 };

afterEach(() => vi.unstubAllGlobals());

describe('without Worker support', () => {
  it('loads, previews and bakes on the main thread', async () => {
    const engine = createCalibrationEngine();
    expect(await engine.load(new ArrayBuffer(4))).toEqual({ width: 64, height: 64 });
    const frame = await engine.preview(settings, size);
    expect(frame).toMatchObject({ width: 64, height: 64 });
    expect(frame!.buffer.byteLength).toBe(64 * 64 * 4);
    const baked = await engine.bake({ ...settings, relief: 0.5 }, size);
    expect(baked.albedo.type).toBe('image/webp');
    expect(baked.normal).not.toBeNull();
    engine.dispose();
  });

  it('answers only the newest of several quick previews', async () => {
    const engine = createCalibrationEngine();
    await engine.load(new ArrayBuffer(4));
    const results = await Promise.all([
      engine.preview(settings, size),
      engine.preview({ ...settings, hue: 10 }, size),
      engine.preview({ ...settings, hue: 20 }, size),
    ]);
    // the first was already running when the others arrived: it is stale once a newer one waits
    expect(results.map((r) => r !== null)).toEqual([false, false, true]);
    engine.dispose();
  });

  it('rejects a load that fails and a bake that fails', async () => {
    const codec = await import('./imageCodec');
    const engine = createCalibrationEngine();
    vi.mocked(codec.decodeToRgba).mockRejectedValueOnce(new Error('cannot decode'));
    await expect(engine.load(new ArrayBuffer(1))).rejects.toThrow('cannot decode');
    await expect(engine.bake(settings, size)).rejects.toThrow('No photo loaded');
    expect(await engine.preview(settings, size)).toBeNull();
    engine.dispose();
  });

  it('rejects pending bakes and drops previews when closed', async () => {
    const engine = createCalibrationEngine();
    await engine.load(new ArrayBuffer(4));
    const bake = engine.bake(settings, size);
    const preview = engine.preview(settings, size);
    engine.dispose();
    await expect(bake).rejects.toThrow('Calibration closed');
    expect(await preview).toBeNull();
  });
});

describe('with a Worker', () => {
  class FakeWorker {
    static last: FakeWorker;
    posted: { type: string; jobId?: number }[] = [];
    terminated = false;
    onmessage: ((e: MessageEvent<CalibrationResponse>) => void) | null = null;
    onerror: ((e: ErrorEvent) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    constructor() {
      FakeWorker.last = this;
    }
    postMessage(m: { type: string; jobId?: number }) {
      this.posted.push(m);
    }
    terminate() {
      this.terminated = true;
    }
    reply(res: CalibrationResponse) {
      this.onmessage?.({ data: res } as MessageEvent<CalibrationResponse>);
    }
  }
  beforeEach(() => vi.stubGlobal('Worker', FakeWorker));

  const frame = (jobId: number): CalibrationResponse => ({
    type: 'preview',
    jobId,
    width: 1,
    height: 1,
    buffer: new ArrayBuffer(4),
  });

  it('keeps one preview in flight and sends only the newest after it', async () => {
    const engine = createCalibrationEngine();
    const w = FakeWorker.last;
    const a = engine.preview(settings, size);
    const b = engine.preview({ ...settings, hue: 1 }, size);
    const c = engine.preview({ ...settings, hue: 2 }, size);
    expect(w.posted.map((m) => m.type)).toEqual(['preview']);
    expect(await b).toBeNull();
    w.reply(frame(w.posted[0]!.jobId!));
    // `a` was overtaken by `c`, which waits: its answer is dropped
    expect(await a).toBeNull();
    expect(w.posted.map((m) => m.type)).toEqual(['preview', 'preview']);
    w.reply(frame(w.posted[1]!.jobId!));
    expect((await c)!.width).toBe(1);
    engine.dispose();
    expect(w.terminated).toBe(true);
  });

  it('delivers a lone preview, a load, a bake and worker errors', async () => {
    const engine = createCalibrationEngine();
    const w = FakeWorker.last;
    const load = engine.load(new ArrayBuffer(1));
    w.reply({ type: 'loaded', width: 9, height: 8 });
    expect(await load).toEqual({ width: 9, height: 8 });

    const p = engine.preview(settings, size);
    w.reply(frame(w.posted.at(-1)!.jobId!));
    expect((await p)!.height).toBe(1);

    const bake = engine.bake(settings, size);
    const albedo = new Blob(['a']);
    w.reply({ type: 'baked', jobId: w.posted.at(-1)!.jobId!, albedo, normal: null });
    expect((await bake).albedo).toBe(albedo);

    const bad = engine.bake(settings, size);
    w.reply({ type: 'error', jobId: w.posted.at(-1)!.jobId!, message: 'out of memory' });
    await expect(bad).rejects.toThrow('out of memory');

    const failing = engine.preview(settings, size);
    const next = engine.preview({ ...settings, hue: 3 }, size);
    w.reply({ type: 'error', jobId: w.posted.at(-1)!.jobId!, message: 'x' });
    expect(await failing).toBeNull();
    w.reply(frame(w.posted.at(-1)!.jobId!));
    expect(await next).not.toBeNull();

    const load2 = engine.load(new ArrayBuffer(1));
    w.reply({ type: 'error', message: 'cannot decode' });
    await expect(load2).rejects.toThrow('cannot decode');
    engine.dispose();
  });

  it('rejects a pending load and bakes and drops previews when the worker crashes', async () => {
    const engine = createCalibrationEngine();
    const w = FakeWorker.last;
    const load = engine.load(new ArrayBuffer(1));
    const bake = engine.bake(settings, size);
    const running = engine.preview(settings, size);
    const waiting = engine.preview({ ...settings, hue: 5 }, size);
    w.onerror?.({ message: 'boom' } as ErrorEvent);
    await expect(load).rejects.toThrow('boom');
    await expect(bake).rejects.toThrow('boom');
    expect(await running).toBeNull();
    expect(await waiting).toBeNull();
    expect(w.terminated).toBe(true);
    // later requests fail at once instead of waiting for a dead worker
    await expect(engine.load(new ArrayBuffer(1))).rejects.toThrow('boom');
    await expect(engine.bake(settings, size)).rejects.toThrow('boom');
    expect(await engine.preview(settings, size)).toBeNull();
    engine.dispose();
  });

  it('treats an unreadable worker message as a failure', async () => {
    const engine = createCalibrationEngine();
    const w = FakeWorker.last;
    const bake = engine.bake(settings, size);
    w.onmessageerror?.();
    await expect(bake).rejects.toThrow('unreadable');
    expect(w.terminated).toBe(true);
    engine.dispose();
  });

  it('falls back to the main thread when the worker cannot be created', async () => {
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('blocked');
        }
      },
    );
    const engine = createCalibrationEngine();
    expect(await engine.load(new ArrayBuffer(4))).toEqual({ width: 64, height: 64 });
    engine.dispose();
  });
});
