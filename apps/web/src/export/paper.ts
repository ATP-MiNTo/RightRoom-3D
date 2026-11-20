import { ROOMPLAN_EXTENSION, roomplanFileName } from '@rp/schema';

/**
 * Paper, scale and raster size for the plan export. Pure: no DOM, no stores. Every length here is
 * paper millimetres unless it says model (plan) millimetres.
 */

export type PaperSize = 'A4' | 'A3';
export type Orientation = 'portrait' | 'landscape';
/** A drawing scale as its denominator (50 means 1:50), or fit the drawing to the page. */
export type PlanScale = number | 'fit';

/** Portrait paper sizes in mm. */
export const PAPERS: Record<PaperSize, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
};

/** Portrait paper sizes in PDF points (1/72 inch), as the PDF MediaBox writes them. */
export const PAPER_POINTS: Record<PaperSize, { w: number; h: number }> = {
  A4: { w: 595, h: 842 },
  A3: { w: 842, h: 1191 },
};

export const PLAN_SCALES = [20, 50, 100, 200] as const;
export const PLAN_DPIS = [150, 300] as const;

/** Space kept clear around the page edge. */
export const PAGE_MARGIN = 10;
/** Height of the strip under the drawing that holds the scale bar and the title block. */
export const TITLE_STRIP = 18;
/** Space kept between the drawing's outermost line and the drawing frame. */
export const DRAWING_PAD = 8;

/** The largest raster the export draws: per side and in total, to protect memory. */
export const MAX_RASTER_SIDE = 16384;
export const MAX_RASTER_PIXELS = 100_000_000;

export interface PageLayout {
  paper: PaperSize;
  orientation: Orientation;
  /** Page size in mm. */
  pageW: number;
  pageH: number;
  /** The scale used, as a denominator. */
  scale: number;
  /** The scale asked for. */
  requested: PlanScale;
  /** True when a fixed scale did not fit and the drawing was scaled to fit instead. */
  fellBack: boolean;
  /** The drawing frame on the page, mm. */
  frame: { x: number; y: number; w: number; h: number };
  /** Where model point (originX, originY) lands on the page, mm. */
  offsetX: number;
  offsetY: number;
  /** The model point drawn at (offsetX, offsetY). */
  originX: number;
  originY: number;
}

/** Page size in mm for a paper and orientation. */
export function pageSize(paper: PaperSize, orientation: Orientation): { w: number; h: number } {
  const p = PAPERS[paper];
  return orientation === 'landscape' ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}

/** Page size in PDF points. */
export function pagePoints(paper: PaperSize, orientation: Orientation): { w: number; h: number } {
  const p = PAPER_POINTS[paper];
  return orientation === 'landscape' ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}

/** The drawing frame of a page: the page less its margins and the title strip. */
export function drawingFrame(pageW: number, pageH: number) {
  return {
    x: PAGE_MARGIN,
    y: PAGE_MARGIN,
    w: pageW - 2 * PAGE_MARGIN,
    h: pageH - 2 * PAGE_MARGIN - TITLE_STRIP,
  };
}

/** The smallest whole denominator at which a model box (mm) fits a frame (mm) with its padding. */
export function fitScale(modelW: number, modelH: number, frameW: number, frameH: number): number {
  const w = frameW - 2 * DRAWING_PAD;
  const h = frameH - 2 * DRAWING_PAD;
  return Math.max(1, Math.ceil(Math.max(modelW / w, modelH / h) - 1e-9));
}

/** True when a model box fits a frame at a scale. */
export function fitsAt(
  modelW: number,
  modelH: number,
  frameW: number,
  frameH: number,
  scale: number,
): boolean {
  return (
    modelW / scale <= frameW - 2 * DRAWING_PAD + 1e-9 &&
    modelH / scale <= frameH - 2 * DRAWING_PAD + 1e-9
  );
}

/**
 * Lays a model box (plan mm) out on a page. Orientation is landscape when the drawing is wider
 * than tall. A fixed scale that does not fit falls back to the fitting scale (`fellBack`). The
 * drawing is centred in the frame.
 */
export function layoutPage(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  paper: PaperSize,
  requested: PlanScale,
): PageLayout {
  const modelW = Math.max(1, bounds.maxX - bounds.minX);
  const modelH = Math.max(1, bounds.maxY - bounds.minY);
  const orientation: Orientation = modelW > modelH ? 'landscape' : 'portrait';
  const page = pageSize(paper, orientation);
  const frame = drawingFrame(page.w, page.h);
  let scale: number;
  let fellBack = false;
  if (requested === 'fit') {
    scale = fitScale(modelW, modelH, frame.w, frame.h);
  } else if (fitsAt(modelW, modelH, frame.w, frame.h, requested)) {
    scale = requested;
  } else {
    scale = fitScale(modelW, modelH, frame.w, frame.h);
    fellBack = true;
  }
  return {
    paper,
    orientation,
    pageW: page.w,
    pageH: page.h,
    scale,
    requested,
    fellBack,
    frame,
    offsetX: frame.x + (frame.w - modelW / scale) / 2,
    offsetY: frame.y + (frame.h - modelH / scale) / 2,
    originX: bounds.minX,
    originY: bounds.minY,
  };
}

export interface RasterSize {
  width: number;
  height: number;
  /** The dots per inch drawn, lower than asked when the size was capped. */
  dpi: number;
  /** True when the size was reduced to stay under the caps. */
  reduced: boolean;
}

/**
 * Pixel size of a page drawn at a resolution, reduced (keeping the aspect) so that no side is over
 * `maxSide` and the area is not over `maxPixels`.
 */
export function rasterSize(
  pageW: number,
  pageH: number,
  dpi: number,
  maxSide = MAX_RASTER_SIDE,
  maxPixels = MAX_RASTER_PIXELS,
): RasterSize {
  const w = (pageW / 25.4) * dpi;
  const h = (pageH / 25.4) * dpi;
  const f = Math.min(1, maxSide / Math.max(w, h), Math.sqrt(maxPixels / (w * h)));
  if (f >= 1) return { width: Math.round(w), height: Math.round(h), dpi, reduced: false };
  // floor, so rounding never takes the result back over a cap
  return {
    width: Math.max(1, Math.floor(w * f)),
    height: Math.max(1, Math.floor(h * f)),
    dpi: Math.floor(dpi * f),
    reduced: true,
  };
}

/** A length of the scale bar in model mm: the longest round length that fits `maxPaper` mm (50). */
export function scaleBarLength(scale: number, maxPaper = 50): number {
  const steps = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000];
  let best = steps[0]!;
  for (const s of steps) if (s / scale <= maxPaper) best = s;
  return best;
}

/** `<name>-plan.png` and the like: the project name made safe for a file name. */
export function exportFileName(projectName: string, suffix: string, ext: string): string {
  // the same clean-up as the `.roomplan` file name
  const base = roomplanFileName(projectName).slice(0, -ROOMPLAN_EXTENSION.length);
  return `${base}-${suffix}.${ext}`;
}
