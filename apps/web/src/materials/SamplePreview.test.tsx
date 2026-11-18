import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SamplePreview, sampleWidthMm } from './SamplePreview';

const pattern = { setTransform: vi.fn() };
const ctx = {
  fillRect: vi.fn(),
  save: vi.fn(),
  restore: vi.fn(),
  beginPath: vi.fn(),
  rect: vi.fn(),
  clip: vi.fn(),
  drawImage: vi.fn(),
  putImageData: vi.fn(),
  translate: vi.fn(),
  scale: vi.fn(),
  createPattern: vi.fn((_source: unknown, _repeat?: string) => pattern),
  fillStyle: '',
  imageSmoothingQuality: 'low',
};
const scaleOf = vi.fn<(x: number, y: number) => void>();

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
  vi.stubGlobal(
    'DOMMatrix',
    class {
      scale(x: number, y: number) {
        scaleOf(x, y);
        return this;
      }
    },
  );
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        public data: Uint8ClampedArray,
        public width: number,
        public height: number,
      ) {}
    },
  );
  for (const f of Object.values(ctx))
    if (typeof f === 'function') (f as ReturnType<typeof vi.fn>).mockClear?.();
  scaleOf.mockClear();
  pattern.setTransform.mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const photo = () => {
  const c = document.createElement('canvas');
  c.width = 400;
  c.height = 200;
  return c;
};
const frame = { width: 8, height: 4, buffer: new ArrayBuffer(8 * 4 * 4) };

const show = (over: Partial<React.ComponentProps<typeof SamplePreview>> = {}) =>
  render(
    <SamplePreview
      photo={photo()}
      frame={frame}
      size={{ w: 600, h: 300 }}
      tiling="repeat"
      split={50}
      onSplit={() => undefined}
      {...over}
    />,
  );

describe('SamplePreview', () => {
  it('spans at least three tiles and at least 60 cm', () => {
    expect(sampleWidthMm({ w: 600, h: 600 })).toBe(1800);
    expect(sampleWidthMm({ w: 50, h: 50 })).toBe(600);
    expect(sampleWidthMm({ w: 9000, h: 100 })).toBe(6000);
  });

  it('is a labelled image with before and after tags and a compare slider', () => {
    show();
    expect(screen.getByRole('img', { name: 'Preview on a sample surface' })).toBeInTheDocument();
    expect(screen.getByText('Before')).toBeInTheDocument();
    expect(screen.getByText('After')).toBeInTheDocument();
    expect(screen.queryByTestId('preview-status')).toBeNull();
  });

  it('tiles the original on the left and the calibrated result on the right at the real size', () => {
    show();
    // two patterns: before, after; each scaled so one tile is 600 mm of an 1800 mm wide panel
    expect(ctx.createPattern).toHaveBeenCalledTimes(2);
    const perMm = 480 / 1800;
    const [bx, by] = scaleOf.mock.calls[0]!;
    expect(bx * 512).toBeCloseTo(600 * perMm, 6);
    expect(by * 256).toBeCloseTo(300 * perMm, 6);
    const [ax, ay] = scaleOf.mock.calls[1]!;
    expect(ax * 8).toBeCloseTo(600 * perMm, 6);
    expect(ay * 4).toBeCloseTo(300 * perMm, 6);
    expect(ctx.clip).toHaveBeenCalledTimes(2);
  });

  it('paints only the after side at 0 and only the before side at 100', () => {
    show({ split: 0 });
    expect(ctx.createPattern).toHaveBeenCalledTimes(1);
    cleanup();
    ctx.createPattern.mockClear();
    show({ split: 100 });
    expect(ctx.createPattern).toHaveBeenCalledTimes(1);
  });

  it('mirrors by repeating a flipped 2 x 2 tile', () => {
    show({ tiling: 'mirror', split: 0 });
    expect(ctx.scale).toHaveBeenCalledWith(-1, 1);
    expect(ctx.scale).toHaveBeenCalledWith(1, -1);
    const source = ctx.createPattern.mock.calls[0]![0] as HTMLCanvasElement;
    expect(source.width).toBe(16);
    expect(source.height).toBe(8);
  });

  it('paints each quadrant of the mirrored tile once', () => {
    // track the transform per drawImage call: x' = tx + sx * x, for a tile of 16 x 8 at 2 x 2
    let tx = 0;
    let ty = 0;
    let sx = 1;
    let sy = 1;
    const stack: number[][] = [];
    const rects: number[][] = [];
    ctx.save.mockImplementation(() => void stack.push([tx, ty, sx, sy]));
    ctx.restore.mockImplementation(() => {
      const [a, b, c, d] = stack.pop()!;
      tx = a!;
      ty = b!;
      sx = c!;
      sy = d!;
    });
    ctx.translate.mockImplementation((x: number, y: number) => {
      tx += x * sx;
      ty += y * sy;
    });
    ctx.scale.mockImplementation((x: number, y: number) => {
      sx *= x;
      sy *= y;
    });
    ctx.drawImage.mockImplementation((tile: HTMLCanvasElement, x: number, y: number) => {
      if (tile.width !== 8) return; // the 2 x 2 canvas draws its 8 x 4 tile
      const xs = [tx + sx * x, tx + sx * (x + tile.width)].sort((a, b) => a - b);
      const ys = [ty + sy * y, ty + sy * (y + tile.height)].sort((a, b) => a - b);
      rects.push([xs[0]!, ys[0]!, xs[1]!, ys[1]!]);
    });
    show({ tiling: 'mirror', split: 0 });
    expect(rects.sort()).toEqual([
      [0, 0, 8, 4],
      [0, 4, 8, 8],
      [8, 0, 16, 4],
      [8, 4, 16, 8],
    ]);
  });

  it('stretch draws the tile once at its real size and no pattern', () => {
    show({ tiling: 'stretch', split: 0 });
    expect(ctx.createPattern).not.toHaveBeenCalled();
    const perMm = 480 / 1800;
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 600 * perMm, 300 * perMm);
  });

  it('says it is preparing until the first frame arrives, and paints nothing without a size', () => {
    show({ frame: null, size: null });
    expect(screen.getByTestId('preview-status')).toHaveTextContent('Preparing preview');
    expect(ctx.createPattern).not.toHaveBeenCalled();
  });

  it('crops the photo to a tile of the right aspect', () => {
    show({ size: { w: 300, h: 600 } });
    // the 2:1 photo is cut to 1:2: a 100 px wide strip of height 200 from the middle
    const call = ctx.drawImage.mock.calls.find((c) => (c as unknown[]).length === 9) as unknown[];
    expect(call[1]).toBe(150);
    expect(call[3]).toBe(100);
    expect(call[4]).toBe(200);
  });

  it('reports the divider moving', () => {
    const onSplit = vi.fn();
    show({ onSplit });
    fireEvent.change(screen.getByTestId('compare-split'), { target: { value: '80' } });
    expect(onSplit).toHaveBeenCalledWith(80);
  });
});
