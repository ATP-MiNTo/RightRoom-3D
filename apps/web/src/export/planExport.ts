import { zlibSync } from 'fflate';
import type { Project } from '@rp/schema';
import {
  buildPlanSvg,
  planBounds,
  type PlanData,
  type PlanDrawOptions,
} from '../plan2d/exportPlan';
import {
  exportFileName,
  layoutPage,
  pagePoints,
  rasterSize,
  type PageLayout,
  type PaperSize,
  type PlanScale,
  type RasterSize,
} from './paper';
import { buildImagePdf, rgbaToRgb } from './pdf';
import { canvasBlob, withRaster } from './rasterize';

export interface PlanExportOptions extends PlanDrawOptions {
  format: 'png' | 'pdf';
  paper: PaperSize;
  scale: PlanScale;
  dpi: number;
}

export interface PreparedPlan {
  svg: string;
  layout: PageLayout;
  raster: RasterSize;
  fileName: string;
  /** Things the user should know: a scale that fell back to fit, a reduced resolution. */
  notes: string[];
}

/** `YYYY-MM-DD` in local time. */
export const isoDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Everything the export needs before drawing pixels: the page layout, the raster size and the SVG.
 * Pure. Null when the project has nothing to draw.
 */
export function preparePlanExport(
  project: Project,
  plan: PlanData,
  options: PlanExportOptions,
  now: Date,
): PreparedPlan | null {
  const bounds = planBounds(project, plan, options);
  if (!bounds) return null;
  const layout = layoutPage(bounds, options.paper, options.scale);
  const raster = rasterSize(layout.pageW, layout.pageH, options.dpi);
  const notes: string[] = [];
  if (layout.fellBack)
    notes.push(
      `The plan does not fit ${options.paper} at 1:${String(options.scale)}, so it was scaled to fit at 1:${layout.scale}.`,
    );
  if (raster.reduced)
    notes.push(`The image was reduced to ${raster.dpi} dpi to stay within the memory limit.`);
  const svg = buildPlanSvg(project, plan, {
    ...options,
    layout,
    date: isoDay(now),
    pixels: { width: raster.width, height: raster.height },
  });
  return {
    svg,
    layout,
    raster,
    fileName: exportFileName(project.name, 'plan', options.format),
    notes,
  };
}

export interface ExportedPlan {
  fileName: string;
  bytes: Uint8Array;
  type: string;
  notes: string[];
}

/** Draws the prepared plan and encodes it as a PNG, or as a one-page PDF with a lossless image. */
export async function renderPlanFile(
  prepared: PreparedPlan,
  format: 'png' | 'pdf',
  title: string,
  now: Date,
): Promise<ExportedPlan> {
  const { width, height } = prepared.raster;
  const bytes = await withRaster(prepared.svg, width, height, async ({ canvas, ctx }) => {
    if (format === 'png')
      return new Uint8Array(await (await canvasBlob(canvas, 'image/png')).arrayBuffer());
    // line art: Flate keeps it sharp where JPEG would blur thin lines and text
    const data = zlibSync(rgbaToRgb(ctx.getImageData(0, 0, width, height).data), { level: 6 });
    const page = pagePoints(prepared.layout.paper, prepared.layout.orientation);
    return buildImagePdf(
      { data, filter: 'FlateDecode', width, height },
      { width: page.w, height: page.h, title, date: now },
    );
  });
  return {
    fileName: prepared.fileName,
    bytes,
    type: format === 'png' ? 'image/png' : 'application/pdf',
    notes: prepared.notes,
  };
}
