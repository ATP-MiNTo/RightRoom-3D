import { describe, expect, it, vi } from 'vitest';
import { createDefaultCalibration, type CalibrationSettings } from '@rp/schema';
import type { RgbaImage } from '@rp/calibration';
import { CalibrationSession, handleRequest, type Codec } from './calibrationCore';

function photo(w: number, h: number): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([(i % w) % 256, (i / w) % 256, 120, 255], i * 4);
  return { width: w, height: h, data };
}

function fakeCodec(w = 2000, h = 1000) {
  const decode = vi.fn(async (_bytes: ArrayBuffer, maxSide: number) => {
    const k = Math.min(1, maxSide / Math.max(w, h));
    return photo(Math.round(w * k), Math.round(h * k));
  });
  const encode = vi.fn(async (img: RgbaImage) => new Blob([`${img.width}x${img.height}`]));
  const codec: Codec = { decode, encode };
  return { codec, decode, encode };
}

const settings = (patch: Partial<CalibrationSettings> = {}): CalibrationSettings => ({
  ...createDefaultCalibration(),
  ...patch,
});
const job = (patch: Partial<CalibrationSettings> = {}) => ({
  settings: settings(patch),
  realSize: { w: 600, h: 300 },
});

describe('CalibrationSession', () => {
  it('loads the photo and reports its stored size', async () => {
    const { codec, decode } = fakeCodec();
    const s = new CalibrationSession(codec);
    expect(await s.load(new ArrayBuffer(4))).toEqual({ width: 2000, height: 1000 });
    expect(decode).toHaveBeenCalledWith(expect.any(ArrayBuffer), 4096);
  });

  it('previews on a copy of at most 1024 px', async () => {
    const s = new CalibrationSession(fakeCodec().codec);
    await s.load(new ArrayBuffer(4));
    const out = s.preview(job());
    expect(out.width).toBe(1024);
    expect(out.height).toBe(512);
  });

  it('lights the preview through the relief and leaves it flat without relief', async () => {
    const s = new CalibrationSession(fakeCodec().codec);
    await s.load(new ArrayBuffer(4));
    const flat = s.preview(job({ relief: 0 }));
    const lit = s.preview(job({ relief: 1 }));
    expect(lit.data).not.toEqual(flat.data);
    expect(lit.data[3]).toBe(255);
  });

  it('bakes once at full resolution and encodes albedo and normal', async () => {
    const { codec, decode, encode } = fakeCodec();
    const s = new CalibrationSession(codec);
    await s.load(new ArrayBuffer(4));
    decode.mockClear();
    const baked = await s.bake(job({ relief: 0.5 }));
    expect(decode).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledWith(expect.any(ArrayBuffer), 4096);
    expect(encode).toHaveBeenCalledTimes(2);
    expect(baked.normal).not.toBeNull();
    // the quad covers the whole 2000 px photo, so the long side is 2000, in the real aspect
    expect(await baked.albedo.text()).toBe('2000x1000');
  });

  it('bakes no normal map when relief is zero', async () => {
    const { codec, encode } = fakeCodec(200, 100);
    const s = new CalibrationSession(codec);
    await s.load(new ArrayBuffer(4));
    const baked = await s.bake(job({ relief: 0 }));
    expect(baked.normal).toBeNull();
    expect(encode).toHaveBeenCalledTimes(1);
  });

  it('refuses work before a photo is loaded', async () => {
    const s = new CalibrationSession(fakeCodec().codec);
    expect(() => s.preview(job())).toThrow('No photo loaded');
    await expect(s.bake(job())).rejects.toThrow('No photo loaded');
  });
});

describe('handleRequest', () => {
  it('answers load, preview and bake, transferring the preview pixels', async () => {
    const s = new CalibrationSession(fakeCodec(400, 200).codec);
    const loaded = await handleRequest(s, { type: 'load', bytes: new ArrayBuffer(2) });
    expect(loaded.res).toEqual({ type: 'loaded', width: 400, height: 200 });
    const p = await handleRequest(s, { type: 'preview', jobId: 3, ...job() });
    expect(p.res).toMatchObject({ type: 'preview', jobId: 3, width: 400, height: 200 });
    expect(p.transfer).toHaveLength(1);
    expect(p.transfer[0]).toBe((p.res as { buffer: ArrayBuffer }).buffer);
    const b = await handleRequest(s, { type: 'bake', jobId: 4, ...job() });
    expect(b.res).toMatchObject({ type: 'baked', jobId: 4 });
  });

  it('turns a failure into an error response with the job id', async () => {
    const s = new CalibrationSession(fakeCodec().codec);
    const p = await handleRequest(s, { type: 'preview', jobId: 9, ...job() });
    expect(p.res).toEqual({ type: 'error', jobId: 9, message: 'No photo loaded' });
    const codec: Codec = {
      decode: () => Promise.reject(new Error('bad bytes')),
      encode: () => Promise.reject(new Error('x')),
    };
    const l = await handleRequest(new CalibrationSession(codec), {
      type: 'load',
      bytes: new ArrayBuffer(1),
    });
    expect(l.res).toEqual({ type: 'error', message: 'bad bytes' });
  });
});
