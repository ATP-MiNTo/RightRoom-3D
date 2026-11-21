import { pickStartQuality, type DeviceSignals } from '../lights/deviceCheck';
import { hasStoredQuality, useUiStore, type Quality } from '../store/uiStore';

/** The WebGL renderer string, unmasked when the browser allows it; null without WebGL. */
function webglRenderer(doc: Document): string | null {
  try {
    const gl = doc.createElement('canvas').getContext('webgl');
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name: unknown = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return typeof name === 'string' ? name : null;
  } catch {
    return null;
  }
}

/** Reads the device signals from the browser, without rendering anything. */
export function readDeviceSignals(win: Window = window): DeviceSignals {
  const cores = win.navigator.hardwareConcurrency;
  const { width, height } = win.screen ?? { width: 0, height: 0 };
  return {
    renderer: webglRenderer(win.document),
    coarsePointer: win.matchMedia?.('(pointer: coarse)').matches ?? false,
    screenShort: width > 0 && height > 0 ? Math.min(width, height) : null,
    cores: typeof cores === 'number' && cores > 0 ? cores : null,
  };
}

/** Whether the check runs in this build: always, except in the e2e build without `?devicecheck=1`. */
function checkEnabled(search: string): boolean {
  if (import.meta.env.VITE_E2E !== '1') return true;
  return new URLSearchParams(search).get('devicecheck') === '1';
}

/**
 * On a device with no quality level stored, picks a start level from cheap signals and stores it,
 * so from then on it is an ordinary choice. Returns the level it stored, or null when it did nothing.
 */
export function runDeviceCheck(
  read: () => DeviceSignals = readDeviceSignals,
  search: string = window.location.search,
): Quality | null {
  if (!checkEnabled(search) || hasStoredQuality()) return null;
  const level = pickStartQuality(read());
  useUiStore.getState().setQuality(level);
  return level;
}
