import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'rp.doorSwings';

/** A fresh copy of the store, as after a reload. */
async function freshStore() {
  vi.resetModules();
  return (await import('./uiStore')).useUiStore;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('door swings preference', () => {
  it('is on by default', async () => {
    expect((await freshStore()).getState().doorSwings).toBe(true);
  });

  it('is stored per device and read back on the next load', async () => {
    const store = await freshStore();
    store.getState().setDoorSwings(false);
    expect(store.getState().doorSwings).toBe(false);
    expect(localStorage.getItem(KEY)).toBe('false');
    expect((await freshStore()).getState().doorSwings).toBe(false);
    (await freshStore()).getState().setDoorSwings(true);
    expect(localStorage.getItem(KEY)).toBe('true');
    expect((await freshStore()).getState().doorSwings).toBe(true);
  });

  it('stays on when storage is blocked, and still flips in memory', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const store = await freshStore();
    expect(store.getState().doorSwings).toBe(true);
    store.getState().setDoorSwings(false);
    expect(store.getState().doorSwings).toBe(false);
  });
});
