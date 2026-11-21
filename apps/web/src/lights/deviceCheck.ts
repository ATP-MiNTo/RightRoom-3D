import type { Quality } from '../store/uiStore';

/** What the browser tells about the device, read without rendering anything. */
export interface DeviceSignals {
  /** The WebGL renderer string, or null when WebGL or the string is not available. */
  renderer: string | null;
  /** Whether the primary pointer is coarse (a finger). */
  coarsePointer: boolean;
  /** The shorter side of the screen in CSS pixels, or null when unknown. */
  screenShort: number | null;
  /** `navigator.hardwareConcurrency`, or null when unknown. */
  cores: number | null;
}

/** Renderers that draw on the CPU; anything above level 1 is too slow there. */
const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i;

/** A screen whose shorter side is at most this many CSS pixels counts as a phone. */
export const PHONE_SCREEN_MAX = 500;

/**
 * The quality level to start with on a device that has none stored. It never picks 4 or 5: those
 * are for the user to choose.
 */
export function pickStartQuality(signals: DeviceSignals): Quality {
  if (signals.renderer !== null && SOFTWARE_RENDERERS.test(signals.renderer)) return 1;
  if (
    signals.coarsePointer &&
    signals.screenShort !== null &&
    signals.screenShort <= PHONE_SCREEN_MAX
  )
    return 2;
  if (signals.cores !== null && signals.cores > 0 && signals.cores <= 4) return 2;
  return 3;
}
