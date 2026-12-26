import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import {
  dismissOfflineReady,
  dismissUpdate,
  pwaEnabled,
  reloadToUpdate,
  resetPwaForTests,
  startPwa,
  usePwa,
  type RegisterSW,
} from './pwa';

const PROD = { prod: true, e2e: '' };
const withSw = { serviceWorker: {} } as unknown as Navigator;

/** A register function that keeps the callbacks it was given, and its update function. */
function fakeRegister() {
  const update = vi.fn((_reload?: boolean) => Promise.resolve());
  let options: RegisterSWOptions = {};
  const register = vi.fn((o: RegisterSWOptions) => {
    options = o;
    return update;
  });
  return { register: register as RegisterSW & typeof register, update, options: () => options };
}

beforeEach(() => {
  resetPwaForTests();
  Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true });
});
afterEach(() => {
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

describe('pwaEnabled', () => {
  it('is on only in the production build, outside the e2e build, with service workers', () => {
    expect(pwaEnabled(PROD, withSw)).toBe(true);
    expect(pwaEnabled({ prod: false, e2e: '' }, withSw)).toBe(false);
    expect(pwaEnabled({ prod: true, e2e: '1' }, withSw)).toBe(false);
    expect(pwaEnabled({ prod: true, e2e: undefined }, withSw)).toBe(true);
    expect(pwaEnabled(PROD, {} as Navigator)).toBe(false);
  });

  it('is off in the desktop app', () => {
    vi.stubGlobal('isTauri', true);
    expect(pwaEnabled(PROD, withSw)).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('startPwa', () => {
  it('does not load or register anything in dev or in the e2e build', async () => {
    const load = vi.fn(() => Promise.resolve(fakeRegister().register));
    expect(await startPwa({ prod: false, e2e: '' }, load)).toBe(false);
    expect(await startPwa({ prod: true, e2e: '1' }, load)).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('does not register without service worker support', async () => {
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    const load = vi.fn(() => Promise.resolve(fakeRegister().register));
    expect(await startPwa(PROD, load)).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('stays quiet when the register module cannot load', async () => {
    expect(await startPwa(PROD, () => Promise.reject(new Error('offline')))).toBe(false);
    expect(usePwa.getState().updateReady).toBe(false);
  });

  it('registers once in production and tracks offline-ready and update-ready', async () => {
    const fake = fakeRegister();
    expect(await startPwa(PROD, () => Promise.resolve(fake.register))).toBe(true);
    expect(fake.register).toHaveBeenCalledTimes(1);
    expect(usePwa.getState()).toMatchObject({ updateReady: false, offlineReady: false });

    fake.options().onOfflineReady?.();
    expect(usePwa.getState().offlineReady).toBe(true);
    dismissOfflineReady();
    expect(usePwa.getState().offlineReady).toBe(false);

    fake.options().onNeedRefresh?.();
    expect(usePwa.getState().updateReady).toBe(true);
    dismissUpdate();
    expect(usePwa.getState()).toMatchObject({ updateReady: true, updateDismissed: true });
    // a newer build found later shows the notice again
    fake.options().onNeedRefresh?.();
    expect(usePwa.getState().updateDismissed).toBe(false);
    // a registration error changes nothing the user sees
    fake.options().onRegisterError?.(new Error('no'));
    expect(usePwa.getState().updateReady).toBe(true);
  });
});

describe('reloadToUpdate', () => {
  it('saves pending edits first, then activates the waiting worker', async () => {
    const fake = fakeRegister();
    await startPwa(PROD, () => Promise.resolve(fake.register));
    const order: string[] = [];
    const flush = vi.fn(async () => {
      order.push('flush');
    });
    fake.update.mockImplementation(async () => {
      order.push('update');
    });
    expect(await reloadToUpdate(flush, () => true)).toBe(true);
    expect(order).toEqual(['flush', 'update']);
    expect(fake.update).toHaveBeenCalledWith(true);
  });

  it('does not reload when the save failed, and says so', async () => {
    const fake = fakeRegister();
    await startPwa(PROD, () => Promise.resolve(fake.register));
    fake.options().onNeedRefresh?.();
    expect(
      await reloadToUpdate(
        () => Promise.resolve(),
        () => false,
      ),
    ).toBe(false);
    expect(fake.update).not.toHaveBeenCalled();
    expect(usePwa.getState().updateBlocked).toBe(true);
    // the next new version starts clean
    fake.options().onNeedRefresh?.();
    expect(usePwa.getState().updateBlocked).toBe(false);
  });

  it('does nothing without a registered worker', async () => {
    expect(
      await reloadToUpdate(
        () => Promise.resolve(),
        () => true,
      ),
    ).toBe(false);
  });
});
