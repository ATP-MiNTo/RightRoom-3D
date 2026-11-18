import { sizeFromLine } from '@rp/calibration';
import { createDefaultCalibration, type CalibrationSettings, type Material } from '@rp/schema';
import { formatLengthValue, tryParseLength, type Mm } from '@rp/units';

export type Tiling = 'repeat' | 'mirror' | 'stretch';

/** Everything the popup edits. Sizes are kept as the text typed, in cm. */
export interface Draft {
  name: string;
  settings: CalibrationSettings;
  width: string;
  height: string;
  /** The typed length of the drawn line, in cm. */
  lineLength: string;
  tiling: Tiling;
  roughness: number;
}

/** A 60 x 60 cm tile is the usual first photo. */
export const DEFAULT_SIZE: { w: Mm; h: Mm } = { w: 600, h: 600 };
export const DEFAULT_RELIEF = 0.5;
export const MIN_SIZE_MM = 5;
export const MAX_SIZE_MM = 20000;
export const DEFAULT_PHOTO_ROUGHNESS = 0.8;

export function defaultSettings(): CalibrationSettings {
  return { ...createDefaultCalibration(), relief: DEFAULT_RELIEF };
}

/** A new material starts from defaults; calibrating again starts from the material's settings. */
export function initialDraft(material?: Material, nameHint = 'New material'): Draft {
  if (material?.source.kind === 'photo') {
    const { realSize, tiling, calibration } = material.source;
    return {
      name: material.name,
      settings: structuredClone(calibration),
      width: formatLengthValue(realSize.w),
      height: formatLengthValue(realSize.h),
      lineLength: calibration.scale.line ? formatLengthValue(calibration.scale.line.length) : '',
      tiling,
      roughness: material.roughness,
    };
  }
  return {
    name: nameHint,
    settings: defaultSettings(),
    width: formatLengthValue(DEFAULT_SIZE.w),
    height: formatLengthValue(DEFAULT_SIZE.h),
    lineLength: '',
    tiling: 'repeat',
    roughness: DEFAULT_PHOTO_ROUGHNESS,
  };
}

/** A typed size in cm as integer mm, or null when it is not a usable length. */
export function sizeMm(text: string): Mm | null {
  const mm = tryParseLength(text, 'cm');
  return mm !== null && mm >= MIN_SIZE_MM && mm <= MAX_SIZE_MM ? mm : null;
}

/** The real size the typed fields give, or null while either is invalid. */
export function realSizeOf(draft: Pick<Draft, 'width' | 'height'>): { w: Mm; h: Mm } | null {
  const w = sizeMm(draft.width);
  const h = sizeMm(draft.height);
  return w !== null && h !== null ? { w, h } : null;
}

/**
 * The size a drawn line gives, as typed fields, or null when there is no line, its length is not
 * a length, or the quad is unusable. The line's length is in the settings too (`scale.line`).
 */
export function sizeFromDraftLine(
  draft: Draft,
  imageWidth: number,
  imageHeight: number,
): { width: string; height: string } | null {
  const line = draft.settings.scale.line;
  const length = tryParseLength(draft.lineLength, 'cm');
  if (!line || length === null || length <= 0) return null;
  const size = sizeFromLine(draft.settings.perspective.corners, imageWidth, imageHeight, {
    a: line.a,
    b: line.b,
    length,
  });
  const usable = (mm: Mm) => mm >= MIN_SIZE_MM && mm <= MAX_SIZE_MM;
  if (!size || !usable(size.w) || !usable(size.h)) return null;
  return { width: formatLengthValue(size.w), height: formatLengthValue(size.h) };
}
