import type { CalibrationSettings } from '@rp/schema';
import type { Mm } from '@rp/units';

export interface CalibrationJob {
  settings: CalibrationSettings;
  realSize: { w: Mm; h: Mm };
}

/** Messages from the page to the calibration worker. */
export type CalibrationRequest =
  | { type: 'load'; bytes: ArrayBuffer }
  | ({ type: 'preview'; jobId: number } & CalibrationJob)
  | ({ type: 'bake'; jobId: number } & CalibrationJob);

/** A preview frame: RGBA pixels with the relief already lit, at most 1024 px on the long side. */
export interface PreviewFrame {
  width: number;
  height: number;
  buffer: ArrayBuffer;
}

/** Messages from the worker back to the page. */
export type CalibrationResponse =
  | { type: 'loaded'; width: number; height: number }
  | ({ type: 'preview'; jobId: number } & PreviewFrame)
  | { type: 'baked'; jobId: number; albedo: Blob; normal: Blob | null }
  | { type: 'error'; jobId?: number; message: string };
