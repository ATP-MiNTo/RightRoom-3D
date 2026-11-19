import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'rp.skyFolded';

/** A fresh copy of the store, as after a reload. */
async function freshStore() {
  vi.resetModules();
  return (await import('./uiStore')).useUiStore;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('sun controls folded preference', () => {
  it('shows the overlay (unfolded) by default', async () => {
    expect((await freshStore()).getState().skyFolded).toBe(false);
  });

  it('is stored per device and read back on the next load', async () => {
    const store = await freshStore();
    store.getState().setSkyFolded(true);
    expect(localStorage.getItem(KEY)).toBe('true');
    expect((await freshStore()).getState().skyFolded).toBe(true);
    (await freshStore()).getState().setSkyFolded(false);
    expect(localStorage.getItem(KEY)).toBe('false');
    expect((await freshStore()).getState().skyFolded).toBe(false);
  });

  it('reads anything but true as unfolded', async () => {
    localStorage.setItem(KEY, 'yes');
    expect((await freshStore()).getState().skyFolded).toBe(false);
  });

  it('works in memory when storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const store = await freshStore();
    expect(store.getState().skyFolded).toBe(false);
    store.getState().setSkyFolded(true);
    expect(store.getState().skyFolded).toBe(true);
  });
});
