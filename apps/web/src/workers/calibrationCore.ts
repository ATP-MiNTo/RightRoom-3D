import {
  calibrate,
  downscale,
  MAX_TEXTURE_SIDE,
  PREVIEW_SIDE,
  shadeRelief,
  type RgbaImage,
} from '@rp/calibration';
import { decodeToRgba, encodeWebp, MAX_PHOTO_SIDE } from '../materials/imageCodec';
import type {
  CalibrationJob,
  CalibrationRequest,
  CalibrationResponse,
  PreviewFrame,
} from './calibrationProtocol';

/** How bytes become pixels and pixels become files. Replaced in tests, where there is no canvas. */
export interface Codec {
  decode(bytes: ArrayBuffer, maxSide: number): Promise<RgbaImage>;
  encode(img: RgbaImage): Promise<Blob>;
}

export const browserCodec: Codec = { decode: decodeToRgba, encode: (img) => encodeWebp(img) };

/**
 * One photo being calibrated. It keeps the stored bytes and a 1024 px working copy; the full
 * resolution pixels (up to 4096 px) exist only while a bake runs.
 */
export class CalibrationSession {
  private bytes: ArrayBuffer | null = null;
  private work: RgbaImage | null = null;

  constructor(private readonly codec: Codec = browserCodec) {}

  async load(bytes: ArrayBuffer): Promise<{ width: number; height: number }> {
    const full = await this.codec.decode(bytes, MAX_PHOTO_SIDE);
    this.bytes = bytes;
    this.work = downscale(full, PREVIEW_SIDE);
    return { width: full.width, height: full.height };
  }

  /** The live preview: the whole pipeline on the working copy, with relief lit by a fixed light. */
  preview(job: CalibrationJob): RgbaImage {
    if (!this.work) throw new Error('No photo loaded');
    const { albedo, normal } = calibrate(this.work, job.settings, job.realSize, PREVIEW_SIDE);
    return normal ? shadeRelief(albedo, normal) : albedo;
  }

  /** The Save bake: full resolution, encoded as WebP. Relief 0 gives no normal map. */
  async bake(job: CalibrationJob): Promise<{ albedo: Blob; normal: Blob | null }> {
    if (!this.bytes) throw new Error('No photo loaded');
    // the full-resolution pixels are only referenced while calibrate runs
    const out = calibrate(
      await this.codec.decode(this.bytes, MAX_PHOTO_SIDE),
      job.settings,
      job.realSize,
      MAX_TEXTURE_SIDE,
    );
    const albedo = await this.codec.encode(out.albedo);
    const normal = out.normal ? await this.codec.encode(out.normal) : null;
    return { albedo, normal };
  }
}

/** Answers one request. Never throws: a failure becomes an `error` response. */
export async function handleRequest(
  session: CalibrationSession,
  req: CalibrationRequest,
): Promise<{ res: CalibrationResponse; transfer: Transferable[] }> {
  try {
    switch (req.type) {
      case 'load': {
        const size = await session.load(req.bytes);
        return { res: { type: 'loaded', ...size }, transfer: [] };
      }
      case 'preview': {
        const img = session.preview(req);
        const frame: PreviewFrame = {
          width: img.width,
          height: img.height,
          buffer: img.data.buffer as ArrayBuffer,
        };
        return { res: { type: 'preview', jobId: req.jobId, ...frame }, transfer: [frame.buffer] };
      }
      case 'bake': {
        const { albedo, normal } = await session.bake(req);
        return { res: { type: 'baked', jobId: req.jobId, albedo, normal }, transfer: [] };
      }
    }
  } catch (e) {
    const jobId = req.type === 'load' ? undefined : req.jobId;
    return {
      res: {
        type: 'error',
        ...(jobId === undefined ? {} : { jobId }),
        message: e instanceof Error ? e.message : String(e),
      },
      transfer: [],
    };
  }
}
