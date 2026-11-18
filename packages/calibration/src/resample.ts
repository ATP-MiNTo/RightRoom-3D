import { createImage, type RgbaImage } from './image';
import { applyHomography, solveHomography, type Quad } from './homography';

/**
 * Straightens the area inside `quad` (pixel corners clockwise from the top-left of the photo)
 * into an `outW` x `outH` image, sampling the photo bilinearly. A quad that cannot be solved
 * falls back to the whole photo.
 */
export function flatten(src: RgbaImage, quad: Quad, outW: number, outH: number): RgbaImage {
  const rect: Quad = [
    { x: 0, y: 0 },
    { x: outW, y: 0 },
    { x: outW, y: outH },
    { x: 0, y: outH },
  ];
  const whole: Quad = [
    { x: 0, y: 0 },
    { x: src.width, y: 0 },
    { x: src.width, y: src.height },
    { x: 0, y: src.height },
  ];
  const m = solveHomography(rect, quad) ?? solveHomography(rect, whole)!;
  const out = createImage(outW, outH);
  const { data } = src;
  const maxX = src.width - 1;
  const maxY = src.height - 1;
  let o = 0;
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++, o += 4) {
      const p = applyHomography(m, { x: x + 0.5, y: y + 0.5 });
      const sx = Math.min(maxX, Math.max(0, p.x - 0.5));
      const sy = Math.min(maxY, Math.max(0, p.y - 0.5));
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(maxX, x0 + 1);
      const y1 = Math.min(maxY, y0 + 1);
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * src.width + x0) * 4;
      const i10 = (y0 * src.width + x1) * 4;
      const i01 = (y1 * src.width + x0) * 4;
      const i11 = (y1 * src.width + x1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      for (let c = 0; c < 4; c++)
        out.data[o + c] =
          data[i00 + c]! * w00 + data[i10 + c]! * w10 + data[i01 + c]! * w01 + data[i11 + c]! * w11;
    }
  }
  return out;
}
