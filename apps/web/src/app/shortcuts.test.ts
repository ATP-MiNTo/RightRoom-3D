import { afterEach, describe, expect, it } from 'vitest';
import { useUiStore } from '../store/uiStore';
import { installShortcuts, shortcutsInstalled } from './shortcuts';

const pressW = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));

afterEach(() => useUiStore.getState().setTool('select'));

describe('installShortcuts', () => {
  it('keeps listening until the last owner is released', () => {
    const a = installShortcuts();
    const b = installShortcuts();
    expect(shortcutsInstalled()).toBe(true);

    a();
    expect(shortcutsInstalled()).toBe(true);
    pressW();
    expect(useUiStore.getState().tool).toBe('wall');

    useUiStore.getState().setTool('select');
    b();
    expect(shortcutsInstalled()).toBe(false);
    pressW();
    expect(useUiStore.getState().tool).toBe('select');
  });

  it('ignores a repeated cleanup', () => {
    const a = installShortcuts();
    const b = installShortcuts();
    a();
    a();
    expect(shortcutsInstalled()).toBe(true);
    b();
    expect(shortcutsInstalled()).toBe(false);
  });
});
