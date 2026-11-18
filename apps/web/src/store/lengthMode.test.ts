import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'rp.lengthMode';

/** A fresh copy of the store, as after a reload. */
async function freshStore() {
  vi.resetModules();
  return (await import('./uiStore')).useUiStore;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('length mode preference', () => {
  it('is the room face by default', async () => {
    expect((await freshStore()).getState().lengthMode).toBe('inner');
  });

  it('is stored per device and read back on the next load', async () => {
    const store = await freshStore();
    store.getState().setLengthMode('centre');
    expect(store.getState().lengthMode).toBe('centre');
    expect(localStorage.getItem(KEY)).toBe('centre');
    expect((await freshStore()).getState().lengthMode).toBe('centre');
    (await freshStore()).getState().setLengthMode('inner');
    expect(localStorage.getItem(KEY)).toBe('inner');
    expect((await freshStore()).getState().lengthMode).toBe('inner');
  });

  it('ignores a stored value it does not know', async () => {
    localStorage.setItem(KEY, 'diagonal');
    expect((await freshStore()).getState().lengthMode).toBe('inner');
  });

  it('stays on the room face when storage is blocked, and still flips in memory', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const store = await freshStore();
    expect(store.getState().lengthMode).toBe('inner');
    store.getState().setLengthMode('centre');
    expect(store.getState().lengthMode).toBe('centre');
  });
});
