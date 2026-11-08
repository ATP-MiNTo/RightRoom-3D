import { describe, expect, it } from 'vitest';
import { createDefaultCalibration, type CalibrationSettings } from '@rp/schema';
import {
  adjustHueSaturation,
  applyHomography,
  applyLight,
  boxBlur,
  calibrate,
  cloneImage,
  createImage,
  downscale,
  evenOut,
  flatten,
  isValidQuad,
  linearToSrgb,
  makeSeamless,
  neutralGain,
  normalMap,
  outputSize,
  quadAspect,
  shadeRelief,
  sizeFromLine,
  solveHomography,
  srgbToLinear,
  textureRepeat,
  tilesAcross,
  type Quad,
  type RgbaImage,
} from './index';

/** An image whose pixel colour comes from `f(x, y)`. */
function paint(
  w: number,
  h: number,
  f: (x: number, y: number) => [number, number, number],
): RgbaImage {
  const img = createImage(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = f(x, y);
      img.data.set([r, g, b, 255], (y * w + x) * 4);
    }
  return img;
}
const px = (img: RgbaImage, x: number, y: number): number[] => [
  ...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4),
];
const rect = (w: number, h: number): Quad => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
];

describe('homography', () => {
  it('maps the four source points onto the four targets', () => {
    const from: Quad = [
      { x: 10, y: 20 },
      { x: 110, y: 30 },
      { x: 100, y: 120 },
      { x: 5, y: 100 },
    ];
    const to = rect(60, 60);
    const m = solveHomography(from, to)!;
    from.forEach((p, i) => {
      const q = applyHomography(m, p);
      expect(q.x).toBeCloseTo(to[i]!.x, 6);
      expect(q.y).toBeCloseTo(to[i]!.y, 6);
    });
  });

  it('is the identity for identical rectangles', () => {
    const m = solveHomography(rect(8, 8), rect(8, 8))!;
    const p = applyHomography(m, { x: 3, y: 5 });
    expect(p.x).toBeCloseTo(3, 9);
    expect(p.y).toBeCloseTo(5, 9);
  });

  it('refuses degenerate points', () => {
    const line: Quad = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ];
    expect(solveHomography(line, rect(4, 4))).toBeNull();
  });

  it('accepts convex quads in either winding and rejects bow-ties and slivers', () => {
    expect(isValidQuad(rect(4, 4))).toBe(true);
    expect(isValidQuad([...rect(4, 4)].reverse() as Quad)).toBe(true);
    const bow: Quad = [
      { x: 0, y: 0 },
      { x: 4, y: 4 },
      { x: 4, y: 0 },
      { x: 0, y: 4 },
    ];
    expect(isValidQuad(bow)).toBe(false);
    expect(isValidQuad([rect(4, 4)[0], rect(4, 4)[0], rect(4, 4)[1], rect(4, 4)[2]])).toBe(false);
  });
});

describe('flatten', () => {
  it('straightens a skewed quad into the pattern inside it', () => {
    // a 2x2 checker drawn into a 200x200 photo, seen with a tilt: corners are known in px
    const photo = paint(200, 200, (x, y) => {
      const u = (x - 50) / 100;
      const v = (y - 50) / 100;
      return u < 0 || u > 1 || v < 0 || v > 1
        ? [0, 0, 255]
        : [u < 0.5 ? 255 : 0, v < 0.5 ? 255 : 0, 0];
    });
    const quad: Quad = [
      { x: 50, y: 50 },
      { x: 150, y: 50 },
      { x: 150, y: 150 },
      { x: 50, y: 150 },
    ];
    const out = flatten(photo, quad, 40, 40);
    expect(px(out, 5, 5)).toEqual([255, 255, 0, 255]);
    expect(px(out, 35, 5)).toEqual([0, 255, 0, 255]);
    expect(px(out, 5, 35)).toEqual([255, 0, 0, 255]);
    expect(px(out, 35, 35)).toEqual([0, 0, 0, 255]);
  });

  it('samples bilinearly between pixels', () => {
    const photo = paint(2, 1, (x) => (x === 0 ? [0, 0, 0] : [200, 200, 200]));
    const out = flatten(photo, rect(2, 1), 4, 1);
    expect(px(out, 1, 0)[0]).toBeGreaterThan(0);
    expect(px(out, 1, 0)[0]).toBeLessThan(px(out, 2, 0)[0]!);
  });

  it('falls back to the whole photo for an unusable quad', () => {
    const photo = paint(4, 4, (x) => [x * 60, 0, 0]);
    const bad: Quad = [
      { x: 1, y: 1 },
      { x: 1, y: 1 },
      { x: 1, y: 1 },
      { x: 1, y: 1 },
    ];
    expect(px(flatten(photo, bad, 4, 4), 3, 0)[0]).toBe(180);
  });
});

describe('scale', () => {
  const corners: CalibrationSettings['perspective']['corners'] = [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.9, y: 0.9 },
    { x: 0.1, y: 0.9 },
  ];

  it('estimates the aspect of the quad in pixels', () => {
    expect(quadAspect(corners, 1000, 500)).toBeCloseTo(2, 9);
    expect(quadAspect(corners, 1000, 1000)).toBeCloseTo(1, 9);
    const flat: typeof corners = [corners[0], corners[0], corners[0], corners[0]];
    expect(quadAspect(flat, 100, 100)).toBe(1);
  });

  it('turns a line over a known length into the real size of the flattened area', () => {
    // a square quad of 800 px, with a line 400 px long (half its width) over 300 mm
    const size = sizeFromLine(corners, 1000, 1000, {
      a: { x: 0.1, y: 0.5 },
      b: { x: 0.5, y: 0.5 },
      length: 300,
    });
    expect(size).toEqual({ w: 600, h: 600 });
  });

  it('keeps the aspect of a non-square quad', () => {
    const size = sizeFromLine(corners, 1000, 500, {
      a: { x: 0.1, y: 0.5 },
      b: { x: 0.9, y: 0.5 },
      length: 1200,
    });
    // 800 x 400 px quad, a line over its whole width
    expect(size).toEqual({ w: 1200, h: 600 });
  });

  it('measures along the perspective-corrected quad', () => {
    const trapezoid: typeof corners = [
      { x: 0.3, y: 0.2 },
      { x: 0.7, y: 0.2 },
      { x: 0.9, y: 0.8 },
      { x: 0.1, y: 0.8 },
    ];
    // the line follows the bottom edge: it spans the full width of the flattened area
    const size = sizeFromLine(trapezoid, 1000, 1000, {
      a: { x: 0.1, y: 0.8 },
      b: { x: 0.9, y: 0.8 },
      length: 500,
    })!;
    expect(size.w).toBe(500);
    expect(size.h).toBeGreaterThan(0);
  });

  it('gives nothing for a zero-length line or a bad quad', () => {
    const p = { x: 0.3, y: 0.3 };
    expect(sizeFromLine(corners, 100, 100, { a: p, b: p, length: 100 })).toBeNull();
    expect(sizeFromLine(corners, 100, 100, { a: p, b: { x: 0.5, y: 0.5 }, length: 0 })).toBeNull();
    const bad: typeof corners = [corners[0], corners[0], corners[0], corners[0]];
    expect(sizeFromLine(bad, 100, 100, { a: p, b: { x: 0.5, y: 0.5 }, length: 5 })).toBeNull();
  });

  it('sizes the output to the real aspect and fits a 60 cm tile exactly 6 times across 360 cm', () => {
    expect(outputSize({ w: 600, h: 300 }, 1024)).toEqual({ w: 1024, h: 512 });
    expect(outputSize({ w: 1, h: 100000 }, 1024).w).toBe(1);
    const repeat = textureRepeat({ w: 600, h: 600 });
    // floor UVs are metres: a 3.6 m floor spans 3.6 UV units
    expect(3.6 * repeat.x).toBeCloseTo(6, 12);
    expect(3.6 * repeat.y).toBeCloseTo(6, 12);
    expect(tilesAcross(3600, 600)).toBe(6);
  });
});

describe('neutral light', () => {
  it('turns a tinted area grey and keeps its brightness', () => {
    const photo = paint(20, 20, () => [250, 220, 140]);
    const gain = neutralGain(photo, { x: 0.5, y: 0.5 });
    expect(gain.b).toBeGreaterThan(1);
    expect(gain.r).toBeLessThan(1);
    const out = cloneImage(photo);
    applyLight(out, gain, 1);
    const [r, g, b] = px(out, 10, 10);
    expect(Math.abs(r! - g!)).toBeLessThanOrEqual(1);
    expect(Math.abs(g! - b!)).toBeLessThanOrEqual(1);
    // mean linear brightness is preserved
    const before = (srgbToLinear(250) + srgbToLinear(220) + srgbToLinear(140)) / 3;
    const after = (srgbToLinear(r!) + srgbToLinear(g!) + srgbToLinear(b!)) / 3;
    expect(after).toBeCloseTo(before, 2);
  });

  it('scales by exposure and leaves a neutral image alone at gain 1 and exposure 1', () => {
    const photo = paint(2, 2, () => [100, 100, 100]);
    const same = cloneImage(photo);
    applyLight(same, { r: 1, g: 1, b: 1 }, 1);
    expect(same.data).toEqual(photo.data);
    applyLight(same, { r: 1, g: 1, b: 1 }, 2);
    expect(px(same, 0, 0)[0]).toBeGreaterThan(100);
    applyLight(same, { r: 1, g: 1, b: 1 }, 0.01);
    expect(px(same, 0, 0)[0]).toBeLessThan(40);
  });

  it('samples near an edge, ignores black and clamps wild gains', () => {
    const photo = paint(8, 8, () => [255, 255, 255]);
    expect(neutralGain(photo, { x: 0, y: 0 })).toEqual({ r: 1, g: 1, b: 1 });
    expect(
      neutralGain(
        paint(4, 4, () => [0, 0, 0]),
        { x: 0.5, y: 0.5 },
      ),
    ).toEqual({
      r: 1,
      g: 1,
      b: 1,
    });
    const extreme = neutralGain(
      paint(4, 4, () => [255, 0, 0]),
      { x: 0.5, y: 0.5 },
    );
    expect(extreme.r).toBeLessThan(1);
    expect(extreme.g).toBe(16);
    expect(neutralGain(createImage(0, 0), { x: 0, y: 0 })).toEqual({ r: 1, g: 1, b: 1 });
  });

  it('round-trips sRGB through linear light', () => {
    for (const v of [0, 1, 30, 128, 200, 255]) expect(linearToSrgb(srgbToLinear(v))).toBe(v);
    expect(linearToSrgb(5)).toBe(255);
    expect(linearToSrgb(-1)).toBe(0);
  });
});

describe('even out', () => {
  const gradient = () => paint(64, 64, (x) => [60 + x * 2, 60 + x * 2, 60 + x * 2]);
  const spread = (img: RgbaImage) => px(img, 60, 30)[0]! - px(img, 3, 30)[0]!;

  it('does nothing at strength 0', () => {
    const img = gradient();
    const copy = cloneImage(img);
    evenOut(img, 0);
    expect(img.data).toEqual(copy.data);
  });

  it('flattens a brightness gradient in proportion to the strength', () => {
    const half = gradient();
    const full = gradient();
    evenOut(half, 0.5);
    evenOut(full, 1);
    expect(spread(half)).toBeLessThan(spread(gradient()));
    expect(spread(full)).toBeLessThan(spread(half));
    expect(spread(full)).toBeLessThan(0.5 * spread(gradient()));
  });

  it('leaves a flat image flat', () => {
    const flat = paint(32, 16, () => [120, 120, 120]);
    evenOut(flat, 1);
    expect(px(flat, 5, 5)[0]).toBeGreaterThanOrEqual(119);
    expect(px(flat, 5, 5)[0]).toBeLessThanOrEqual(121);
  });

  it('blurs a grid by running sums, keeping the mean', () => {
    const grid = new Float32Array(81);
    grid[40] = 25;
    const out = boxBlur(grid, 9, 9, 1);
    expect(out[40]).toBeCloseTo(25 / 9, 5);
    expect(out.reduce((a, b) => a + b, 0)).toBeCloseTo(25, 4);
    const twice = boxBlur(grid, 9, 9, 1, 2);
    expect(twice[42]).toBeGreaterThan(out[42]!);
  });
});

describe('hue and saturation', () => {
  it('rotates hue', () => {
    const img = paint(1, 1, () => [255, 0, 0]);
    adjustHueSaturation(img, 120, 0);
    expect(px(img, 0, 0)).toEqual([0, 255, 0, 255]);
    adjustHueSaturation(img, 120, 0);
    expect(px(img, 0, 0)).toEqual([0, 0, 255, 255]);
    adjustHueSaturation(img, -60, 0);
    expect(px(img, 0, 0)).toEqual([0, 255, 255, 255]);
  });

  it('removes and boosts saturation, and leaves greys alone', () => {
    const grey = paint(1, 1, () => [90, 90, 90]);
    adjustHueSaturation(grey, 90, 1);
    expect(px(grey, 0, 0)).toEqual([90, 90, 90, 255]);
    const dull = paint(1, 1, () => [200, 100, 100]);
    adjustHueSaturation(dull, 0, -1);
    expect(px(dull, 0, 0).slice(0, 3)).toEqual([200, 200, 200]);
    const vivid = paint(1, 1, () => [200, 150, 150]);
    adjustHueSaturation(vivid, 0, 0.5);
    expect(px(vivid, 0, 0)[1]).toBeLessThan(150);
    const black = paint(1, 1, () => [0, 0, 0]);
    adjustHueSaturation(black, 30, 0.2);
    expect(px(black, 0, 0)).toEqual([0, 0, 0, 255]);
  });

  it('covers every hue sector', () => {
    const img = paint(6, 1, (x) => {
      const hues: [number, number, number][] = [
        [255, 0, 0],
        [255, 255, 0],
        [0, 255, 0],
        [0, 255, 255],
        [0, 0, 255],
        [255, 0, 255],
      ];
      return hues[x]!;
    });
    const before = cloneImage(img);
    adjustHueSaturation(img, 360 - 1e-9, 0.0);
    for (let i = 0; i < 6; i++) expect(px(img, i, 0)).toEqual(px(before, i, 0));
  });
});

describe('seamless', () => {
  const noise = (w: number, h: number) =>
    paint(w, h, (x, y) => {
      const v = (x * 37 + y * 91 + x * y * 13) % 256;
      return [v, (v * 3) % 256, (v * 7) % 256];
    });

  it.each([
    [32, 32],
    [33, 21],
    [10, 40],
  ])('makes opposite edges match for %i x %i', (w, h) => {
    const out = makeSeamless(noise(w, h), 0.25);
    expect(out.width).toBe(w);
    expect(out.height).toBe(h);
    for (let y = 0; y < h; y++) expect(px(out, 0, y)).toEqual(px(out, w - 1, y));
    for (let x = 0; x < w; x++) expect(px(out, x, 0)).toEqual(px(out, x, h - 1));
  });

  it('leaves the middle of the tile alone', () => {
    const src = noise(40, 40);
    const out = makeSeamless(src, 0.1);
    // the centre of the result came from the corners of the source, so compare a point far from
    // both: with a 4 px band the pixel at (10, 10) is outside every band
    expect(px(out, 10, 10)).toEqual(px(src, 10, 10));
  });

  it('with no blend width only rolls and rolls back', () => {
    const src = noise(16, 16);
    expect(makeSeamless(src, 0).data).toEqual(src.data);
  });

  it('copies a tiny image', () => {
    const src = noise(1, 1);
    expect(makeSeamless(src, 0.5).data).toEqual(src.data);
  });
});

describe('relief', () => {
  // 1024 px on the long side, where the strength is not rescaled
  const ramp = () => paint(1024, 3, (x) => [(x % 16) * 16, (x % 16) * 16, (x % 16) * 16]);

  it('is flat for a flat image and for strength 0', () => {
    const flat = paint(8, 8, () => [100, 100, 100]);
    expect(px(normalMap(flat, 1), 4, 4)).toEqual([128, 128, 255, 255]);
    expect(px(normalMap(ramp(), 0), 100, 1)).toEqual([128, 128, 255, 255]);
  });

  it('tilts away from rising brightness', () => {
    const out = normalMap(ramp(), 1);
    // brightness rises to the right, so the surface faces left: red below 128
    expect(px(out, 104, 1)[0]).toBeLessThan(100);
    expect(px(out, 104, 1)[1]).toBe(128);
    const down = normalMap(
      paint(3, 1024, (_x, y) => [(y % 16) * 16, (y % 16) * 16, (y % 16) * 16]),
      1,
    );
    // brightness rises down the image (towards lower v), so the surface faces up in v
    expect(px(down, 1, 104)[1]).toBeGreaterThan(156);
  });

  it('scales with strength and wraps at the edges', () => {
    const weak = px(normalMap(ramp(), 0.2), 104, 1)[0]!;
    const strong = px(normalMap(ramp(), 1), 104, 1)[0]!;
    expect(strong).toBeLessThan(weak);
    // the wrap from the brightest column to the darkest is a steep step the other way
    expect(px(normalMap(ramp(), 1), 0, 1)[0]).toBeGreaterThan(128);
    // a bigger map is rescaled so its slopes match the 1024 px preview
    const big = paint(2048, 3, (x) => [(x % 32) * 8, (x % 32) * 8, (x % 32) * 8]);
    expect(
      Math.abs(px(normalMap(big, 1), 208, 1)[0]! - px(normalMap(ramp(), 1), 104, 1)[0]!),
    ).toBeLessThan(4);
  });
});

describe('relief preview shading', () => {
  it('leaves colour alone on a flat normal and shades slopes', () => {
    const albedo = paint(2, 1, () => [100, 100, 100]);
    const flat = paint(2, 1, () => [128, 128, 255]);
    expect(px(shadeRelief(albedo, flat), 0, 0).slice(0, 3)).toEqual([100, 100, 100]);
    // normal tilted towards the light (up and left) is brighter, away from it darker
    const lit = paint(2, 1, (x) => (x === 0 ? [60, 200, 220] : [200, 60, 220]));
    const out = shadeRelief(albedo, lit);
    expect(px(out, 0, 0)[0]).toBeGreaterThan(100);
    expect(px(out, 1, 0)[0]).toBeLessThan(100);
  });
});

describe('downscale', () => {
  it('averages blocks and keeps small images', () => {
    const src = paint(4, 4, (x, y) => ((x + y) % 2 ? [200, 0, 0] : [0, 0, 0]));
    expect(downscale(src, 8)).toBe(src);
    const small = downscale(src, 2);
    expect(small.width).toBe(2);
    expect(small.height).toBe(2);
    expect(px(small, 0, 0)).toEqual([100, 0, 0, 255]);
  });

  it('handles non-integer ratios and keeps the aspect', () => {
    const src = paint(30, 10, () => [90, 90, 90]);
    const out = downscale(src, 7);
    expect(out.width).toBe(7);
    expect(out.height).toBe(2);
    expect(px(out, 3, 1).slice(0, 3)).toEqual([90, 90, 90]);
  });
});

describe('calibrate', () => {
  const settings = (patch: Partial<CalibrationSettings> = {}): CalibrationSettings => ({
    ...createDefaultCalibration(),
    ...patch,
  });

  it('flattens the quad to the real aspect ratio and tiles the pattern', () => {
    const photo = paint(100, 100, (x) => (x < 50 ? [255, 0, 0] : [0, 0, 255]));
    const out = calibrate(photo, settings(), { w: 600, h: 300 }, 64);
    expect(out.albedo.width).toBe(64);
    expect(out.albedo.height).toBe(32);
    expect(out.normal).toBeNull();
    expect(px(out.albedo, 2, 2)[0]).toBe(255);
    expect(px(out.albedo, 60, 2)[2]).toBe(255);
  });

  it('never makes the output larger than the photo allows', () => {
    const photo = paint(50, 50, () => [10, 20, 30]);
    const out = calibrate(photo, settings(), { w: 500, h: 500 }, 4096);
    expect(out.albedo.width).toBe(50);
  });

  it('uses the whole photo when the corners are unusable', () => {
    const photo = paint(40, 20, () => [10, 20, 30]);
    const c = { x: 0.5, y: 0.5 };
    const out = calibrate(
      photo,
      settings({ perspective: { corners: [c, c, c, c] } }),
      { w: 400, h: 200 },
      40,
    );
    expect(out.albedo.width).toBe(40);
  });

  it('removes a yellow cast at the picked point and bakes no scene light into the albedo', () => {
    // a yellow-lit board: a white patch (the reference) on a warm brown surface
    const yellow = (r: number, g: number, b: number): [number, number, number] => [
      Math.round(r * 1.0),
      Math.round(g * 0.9),
      Math.round(b * 0.55),
    ];
    const photo = paint(64, 64, (x, y) =>
      x >= 24 && x < 40 && y >= 24 && y < 40 ? yellow(235, 235, 235) : yellow(150, 110, 80),
    );
    const point = { x: 0.5, y: 0.5 };
    const gain = neutralGain(photo, point, 3);
    const s = settings({ neutralLight: { picked: point, gain, exposure: 1 } });
    const out = calibrate(photo, s, { w: 640, h: 640 }, 64);
    const [r, g, b] = px(out.albedo, 32, 32);
    expect(Math.abs(r! - g!)).toBeLessThanOrEqual(1);
    expect(Math.abs(g! - b!)).toBeLessThanOrEqual(1);
    // the brown outside the patch keeps its hue but loses the yellow: it is warm, not yellow-green
    const [br, bg, bb] = px(out.albedo, 5, 5);
    expect(br).toBeGreaterThan(bg!);
    expect(bb! / bg!).toBeGreaterThan(110 * 0.55 * 0 + 0.65);
    // without the correction the picked patch is visibly yellow
    const raw = calibrate(photo, settings(), { w: 640, h: 640 }, 64);
    expect(px(raw.albedo, 32, 32)[0]! - px(raw.albedo, 32, 32)[2]!).toBeGreaterThan(40);
  });

  it('runs every stage, makes a tiling albedo and a normal map', () => {
    const photo = paint(80, 80, (x, y) => [(x * 5) % 256, (y * 3) % 256, 90]);
    const out = calibrate(
      photo,
      settings({
        evenOut: 0.5,
        hue: 20,
        saturation: 0.2,
        seamless: { on: true, blendWidth: 0.2 },
        relief: 0.5,
        neutralLight: { gain: { r: 1, g: 1.1, b: 1 }, exposure: 1.2 },
      }),
      { w: 500, h: 500 },
      64,
    );
    const a = out.albedo;
    for (let y = 0; y < a.height; y++) expect(px(a, 0, y)).toEqual(px(a, a.width - 1, y));
    expect(out.normal).not.toBeNull();
    expect(out.normal!.width).toBe(a.width);
    expect(px(out.normal!, 3, 3)[3]).toBe(255);
  });
});

describe('image helpers', () => {
  it('clones deeply', () => {
    const a = createImage(2, 2);
    const b = cloneImage(a);
    b.data[0] = 9;
    expect(a.data[0]).toBe(0);
  });
});
