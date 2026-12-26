import { isTauri } from '@tauri-apps/api/core';
import { create } from 'zustand';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';

/**
 * Offline install: registers the service worker that vite-plugin-pwa builds (production build
 * only) and tracks what the shell tells the user about it. See docs/features/offline-install.md.
 * Nothing here is persisted; every flag is for this page load.
 */
export interface PwaState {
  /** A new build is installed and waiting; the page still runs the old one. */
  updateReady: boolean;
  /** The update notice was dismissed for this page load. */
  updateDismissed: boolean;
  /** Reload was pressed but the pending edits could not be saved, so the page did not reload. */
  updateBlocked: boolean;
  /** The first install finished: the whole app is cached for offline use. */
  offlineReady: boolean;
}

const initial: PwaState = {
  updateReady: false,
  updateDismissed: false,
  updateBlocked: false,
  offlineReady: false,
};

export const usePwa = create<PwaState>(() => initial);

/** Sends the waiting worker skipWaiting; the page reloads when it takes control. */
type UpdateSW = (reloadPage?: boolean) => Promise<void>;
export type RegisterSW = (options: RegisterSWOptions) => UpdateSW;

let updateSW: UpdateSW | null = null;

/** The build flags that decide whether a service worker is registered. */
export interface PwaEnv {
  prod: boolean;
  /** `import.meta.env.VITE_E2E`: '1' in the e2e build. */
  e2e: string | undefined;
}

/**
 * True only in the production build, outside the e2e build, in a browser with service workers.
 * The dev server and the e2e build have no service worker (vite.config.ts disables the plugin),
 * and the desktop app must not register one: it updates through its own installer.
 */
export function pwaEnabled(
  env: PwaEnv,
  nav: Navigator | undefined = globalThis.navigator,
): boolean {
  return env.prod && env.e2e !== '1' && !isTauri() && nav !== undefined && 'serviceWorker' in nav;
}

const loadRegister = (): Promise<RegisterSW> =>
  import('virtual:pwa-register').then((m) => m.registerSW);

/**
 * Registers the service worker when `pwaEnabled`. The register module (and workbox-window in it)
 * is loaded on demand, so neither is in the start-up bundle; workbox-window registers after the
 * window's load event. Returns whether it registered.
 */
export async function startPwa(env: PwaEnv, load: () => Promise<RegisterSW> = loadRegister) {
  if (!pwaEnabled(env)) return false;
  let register: RegisterSW;
  try {
    register = await load();
  } catch {
    return false;
  }
  updateSW = register({
    onNeedRefresh: () =>
      usePwa.setState({ updateReady: true, updateDismissed: false, updateBlocked: false }),
    onOfflineReady: () => usePwa.setState({ offlineReady: true }),
    // a failed registration only means no offline copy; the app runs as before
    onRegisterError: () => {},
  });
  return true;
}

/**
 * The update notice's Reload: saves pending edits first, then activates the waiting worker, which
 * reloads the page once it controls it. When the save failed (`saved()` is false afterwards) it
 * does not reload, so no edit is lost, and the notice says why. Returns whether it reloads.
 */
export async function reloadToUpdate(
  flush: () => Promise<void>,
  saved: () => boolean,
): Promise<boolean> {
  await flush();
  if (!saved() || !updateSW) {
    usePwa.setState({ updateBlocked: true });
    return false;
  }
  await updateSW(true);
  return true;
}

export const dismissUpdate = (): void => usePwa.setState({ updateDismissed: true });
export const dismissOfflineReady = (): void => usePwa.setState({ offlineReady: false });

/** Resets the module for tests. */
export function resetPwaForTests(): void {
  updateSW = null;
  usePwa.setState(initial, true);
}
