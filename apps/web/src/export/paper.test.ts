import { describe, expect, it } from 'vitest';
import {
  DRAWING_PAD,
  exportFileName,
  fitScale,
  layoutPage,
  pagePoints,
  pageSize,
  rasterSize,
  scaleBarLength,
} from './paper';

const box = (w: number, h: number) => ({ minX: 0, minY: 0, maxX: w, maxY: h });

describe('paper and scale', () => {
  it('has A4 and A3 in mm and in points, turned for landscape', () => {
    expect(pageSize('A4', 'portrait')).toEqual({ w: 210, h: 297 });
    expect(pageSize('A4', 'landscape')).toEqual({ w: 297, h: 210 });
    expect(pageSize('A3', 'landscape')).toEqual({ w: 420, h: 297 });
    expect(pagePoints('A4', 'portrait')).toEqual({ w: 595, h: 842 });
    expect(pagePoints('A3', 'portrait')).toEqual({ w: 842, h: 1191 });
    expect(pagePoints('A3', 'landscape')).toEqual({ w: 1191, h: 842 });
  });

  it('turns the page landscape for a wide drawing and portrait for a tall one', () => {
    expect(layoutPage(box(6000, 4000), 'A4', 50).orientation).toBe('landscape');
    expect(layoutPage(box(4000, 6000), 'A4', 50).orientation).toBe('portrait');
  });

  it('keeps a chosen scale that fits and centres the drawing in the frame', () => {
    const l = layoutPage({ minX: 1000, minY: -500, maxX: 7000, maxY: 3500 }, 'A4', 50);
    expect(l).toMatchObject({
      scale: 50,
      fellBack: false,
      requested: 50,
      originX: 1000,
      originY: -500,
    });
    // 6000 x 4000 mm at 1:50 is 120 x 80 mm on paper
    expect(l.offsetX + 120 / 2).toBeCloseTo(l.frame.x + l.frame.w / 2);
    expect(l.offsetY + 80 / 2).toBeCloseTo(l.frame.y + l.frame.h / 2);
  });

  it('falls back to the fitting scale when the chosen scale does not fit the paper', () => {
    const l = layoutPage(box(20_000, 10_000), 'A4', 50);
    expect(l.fellBack).toBe(true);
    expect(l.scale).toBe(fitScale(20_000, 10_000, l.frame.w, l.frame.h));
    expect(l.scale).toBeGreaterThan(50);
    // the same drawing fits A3 at 1:100
    expect(layoutPage(box(20_000, 10_000), 'A3', 100)).toMatchObject({
      scale: 100,
      fellBack: false,
    });
  });

  it('fits to the page with the smallest whole scale that leaves the padding', () => {
    const l = layoutPage(box(10_000, 5_000), 'A4', 'fit');
    expect(l.fellBack).toBe(false);
    const w = l.frame.w - 2 * DRAWING_PAD;
    const h = l.frame.h - 2 * DRAWING_PAD;
    expect(10_000 / l.scale).toBeLessThanOrEqual(w);
    expect(5_000 / l.scale).toBeLessThanOrEqual(h);
    expect(10_000 / (l.scale - 1) > w || 5_000 / (l.scale - 1) > h).toBe(true);
  });

  it('sizes the raster from the paper and dpi', () => {
    expect(rasterSize(210, 297, 150)).toEqual({
      width: 1240,
      height: 1754,
      dpi: 150,
      reduced: false,
    });
    expect(rasterSize(420, 297, 300)).toEqual({
      width: 4961,
      height: 3508,
      dpi: 300,
      reduced: false,
    });
  });

  it('caps the raster side and area, keeping the aspect', () => {
    const side = rasterSize(420, 297, 300, 2000, Infinity);
    expect(side.reduced).toBe(true);
    expect(Math.max(side.width, side.height)).toBeLessThanOrEqual(2000);
    expect(side.width / side.height).toBeCloseTo(420 / 297, 2);
    expect(side.dpi).toBeLessThan(300);
    const area = rasterSize(420, 297, 1200);
    expect(area.reduced).toBe(true);
    expect(area.width * area.height).toBeLessThanOrEqual(100_000_000);
    expect(Math.max(area.width, area.height)).toBeLessThanOrEqual(16384);
  });

  it('picks a round scale bar length that fits 50 mm of paper', () => {
    expect(scaleBarLength(20)).toBe(1000);
    expect(scaleBarLength(50)).toBe(2000);
    expect(scaleBarLength(100)).toBe(5000);
    expect(scaleBarLength(200)).toBe(10_000);
  });

  it('names the files after the project', () => {
    expect(exportFileName('My home', 'plan', 'png')).toBe('My home-plan.png');
    expect(exportFileName('a/b:c', 'view', 'png')).toBe('a-b-c-view.png');
    expect(exportFileName('  ', 'plan', 'pdf')).toBe('project-plan.pdf');
  });
});
