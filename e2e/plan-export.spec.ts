import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Page } from '@playwright/test';
import {
  drawStandardRoom,
  openApp,
  openExport,
  pickObject,
  project,
  tool,
  waitSaved,
} from './helpers';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

async function bytesOf(download: Download): Promise<Buffer> {
  return readFile(await download.path());
}

/** Width and height from a PNG's IHDR chunk, after checking the signature. */
function pngSize(png: Buffer): { width: number; height: number } {
  expect([...png.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
  expect(png.subarray(12, 16).toString('latin1')).toBe('IHDR');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** How many distinct colours a PNG has on a coarse grid, decoded by the browser. */
const colourCount = (page: Page, png: Buffer) =>
  page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bmp = await createImageBitmap(blob);
    const c = new OffscreenCanvas(64, 36);
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0, 64, 36);
    const d = ctx.getImageData(0, 0, 64, 36).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
    return seen.size;
  }, png.toString('base64'));

async function exportOnce(page: Page): Promise<Download> {
  const wait = page.waitForEvent('download');
  await page.getByTestId('export-run').click();
  return wait;
}

test('the plan exports as PNG and PDF with only the ticked objects, and the 3D view as a PNG', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');

  // two objects; the second is unticked for the plan export
  await pickObject(page, 'box');
  await pickObject(page, 'cylinder');
  await expect.poll(async () => Object.keys((await project(page)).objects).length).toBe(2);
  await page.getByTestId('object-plan-export').uncheck();
  await waitSaved(page);
  const objects = Object.values((await project(page)).objects);
  const p = await project(page);
  const [ticked, unticked] = [
    objects.find((o) => p.parts[o.partIds[0]!]!.shape.kind === 'box')!,
    objects.find((o) => p.parts[o.partIds[0]!]!.shape.kind === 'cylinder')!,
  ];

  // the drawing itself: walls, labels, the ticked object only
  const svg = (await page.evaluate(() => window.__RP_TEST__.planExportSvg()))!;
  expect(svg).toContain(`data-object="${ticked.id}"`);
  expect(svg).not.toContain(`data-object="${unticked.id}"`);
  expect(svg).toContain('400 cm');
  expect(svg).toContain('350 cm');
  expect(svg).toContain('Scale 1:50');

  // PNG on A4 at 150 dpi: the 400 x 350 cm room is wider than tall, so the page is landscape
  await openExport(page, 'plan');
  await expect(page.getByTestId('export-dpi')).toHaveValue('150');
  const png = await exportOnce(page);
  expect(png.suggestedFilename()).toBe('My home-plan.png');
  const pngBytes = await bytesOf(png);
  expect(pngSize(pngBytes)).toEqual({ width: 1754, height: 1240 });
  expect(await colourCount(page, pngBytes)).toBeGreaterThan(2);
  await expect(page.getByTestId('export-dialog').getByTestId('message')).toContainText(
    'Exported the plan as My home-plan.png',
  );

  // PDF of the same page
  await page.getByTestId('export-format').selectOption('pdf');
  const pdf = await exportOnce(page);
  expect(pdf.suggestedFilename()).toBe('My home-plan.pdf');
  const pdfText = (await bytesOf(pdf)).toString('latin1');
  expect(pdfText.startsWith('%PDF-')).toBe(true);
  expect(pdfText).toContain('/MediaBox [0 0 842 595]');
  expect(pdfText).toContain('/Width 1754 /Height 1240');
  expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true);
  const xref = Number(/startxref\n(\d+)\n%%EOF/.exec(pdfText)![1]);
  expect(pdfText.slice(xref, xref + 4)).toBe('xref');
  await page.getByTestId('export-close').click();
  await expect(page.getByTestId('export-dialog')).toBeHidden();

  // a 1920 x 1080 screenshot of the 3D view, at that size whatever the pane's size
  await openExport(page, 'view');
  const shot = await exportOnce(page);
  expect(shot.suggestedFilename()).toBe('My home-view.png');
  const shotBytes = await bytesOf(shot);
  expect(pngSize(shotBytes)).toEqual({ width: 1920, height: 1080 });
  expect(await colourCount(page, shotBytes)).toBeGreaterThan(4);
  // the canvas is back at its own size
  const canvas = page.getByTestId('viewport3d').locator('canvas');
  const box = (await canvas.boundingBox())!;
  const drawn = await canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height]);
  expect(Math.abs(drawn[0]! / box.width - drawn[1]! / box.height)).toBeLessThan(0.05);
  expect(drawn[0]).not.toBe(1920);
});
