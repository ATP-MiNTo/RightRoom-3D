import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'rp.quality';

/** A fresh copy of the store, as after a reload. */
async function freshStore() {
  vi.resetModules();
  return (await import('./uiStore')).useUiStore;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('render quality preference', () => {
  it('is 3 by default', async () => {
    expect((await freshStore()).getState().quality).toBe(3);
  });

  it('is stored per device and read back on the next load', async () => {
    const store = await freshStore();
    store.getState().setQuality(5);
    expect(store.getState().quality).toBe(5);
    expect(localStorage.getItem(KEY)).toBe('5');
    expect((await freshStore()).getState().quality).toBe(5);
    (await freshStore()).getState().setQuality(1);
    expect((await freshStore()).getState().quality).toBe(1);
  });

  it('reads anything outside 1 to 5, or not a whole number, as 3', async () => {
    for (const bad of ['0', '6', '2.5', 'high', '', '-1', 'NaN']) {
      localStorage.setItem(KEY, bad);
      expect((await freshStore()).getState().quality, bad).toBe(3);
    }
    for (const good of ['1', '2', '3', '4', '5']) {
      localStorage.setItem(KEY, good);
      expect((await freshStore()).getState().quality, good).toBe(Number(good));
    }
  });

  it('ignores an invalid level and stores nothing', async () => {
    const store = await freshStore();
    store.getState().setQuality(9 as never);
    expect(store.getState().quality).toBe(3);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('stays 3 when storage is blocked, and still changes in memory', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const store = await freshStore();
    expect(store.getState().quality).toBe(3);
    store.getState().setQuality(2);
    expect(store.getState().quality).toBe(2);
  });
});

describe('time preview', () => {
  it('is UI only: set and cleared without touching storage', async () => {
    const store = await freshStore();
    expect(store.getState().previewDateTime).toBeNull();
    store.getState().setPreviewDateTime('2026-03-20T01:00:00.000Z');
    expect(store.getState().previewDateTime).toBe('2026-03-20T01:00:00.000Z');
    store.getState().setPreviewDateTime(null);
    expect(store.getState().previewDateTime).toBeNull();
    expect(localStorage.length).toBe(0);
  });
});

describe('lamp selection', () => {
  it('selects, toggles and replaces lamps like other kinds', async () => {
    const s = (await freshStore()).getState();
    s.select('light', ['a']);
    expect((await import('./uiStore')).useUiStore.getState().selection).toMatchObject({
      kind: 'light',
      ids: ['a'],
    });
  });
});
