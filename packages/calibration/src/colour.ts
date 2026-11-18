import type { RgbaImage } from './image';

/**
 * Shifts hue by `hue` degrees and scales saturation by `1 + saturation` (-1 greys out, 1
 * doubles), in HSV. Changes `img`. Does nothing for the neutral setting.
 */
export function adjustHueSaturation(img: RgbaImage, hue: number, saturation: number): void {
  if (hue === 0 && saturation === 0) return;
  const d = img.data;
  const satScale = 1 + saturation;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]! / 255;
    const g = d[i + 1]! / 255;
    const b = d[i + 2]! / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    let h = 0;
    if (delta > 0) {
      if (max === r) h = ((g - b) / delta + 6) % 6;
      else if (max === g) h = (b - r) / delta + 2;
      else h = (r - g) / delta + 4;
    }
    h = (((h * 60 + hue) % 360) + 360) % 360;
    const s = Math.min(1, Math.max(0, max === 0 ? 0 : (delta / max) * satScale));
    // HSV -> RGB
    const c = max * s;
    const hp = h / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    const m = max - c;
    const [rr, gg, bb] =
      hp < 1
        ? [c, x, 0]
        : hp < 2
          ? [x, c, 0]
          : hp < 3
            ? [0, c, x]
            : hp < 4
              ? [0, x, c]
              : hp < 5
                ? [x, 0, c]
                : [c, 0, x];
    d[i] = (rr + m) * 255;
    d[i + 1] = (gg + m) * 255;
    d[i + 2] = (bb + m) * 255;
  }
}
