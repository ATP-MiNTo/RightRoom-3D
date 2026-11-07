import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useUiStore } from '../store/uiStore';
import { Toolbar } from './Toolbar';
import { systemPrefersDark, THEME_KEY } from '../store/theme';
import { startThemeSync } from './themeSync';

function Harness() {
  return <Toolbar onProjects={() => undefined} onLibrary={() => undefined} />;
}

let stop: (() => void) | undefined;
/** Refreshes the system flag the way module load does, then starts the sync and the toolbar. */
function mount() {
  useUiStore.setState({ systemDark: systemPrefersDark() });
  stop = startThemeSync();
  return render(<Harness />);
}

type Listener = (e: { matches: boolean }) => void;

function stubMatchMedia(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<Listener>();
  const add = vi.fn((_t: string, l: Listener) => listeners.add(l));
  const remove = vi.fn((_t: string, l: Listener) => listeners.delete(l));
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      get matches() {
        return dark;
      },
      addEventListener: add,
      removeEventListener: remove,
    })),
  );
  return {
    add,
    remove,
    listeners,
    setDark(v: boolean) {
      dark = v;
      act(() => listeners.forEach((l) => l({ matches: v })));
    },
  };
}

const choose = (v: string) =>
  fireEvent.change(screen.getByTestId('theme-select'), { target: { value: v } });
const theme = () => document.documentElement.dataset.theme;

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  useUiStore.setState({ themePref: 'auto', systemDark: false });
});
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.unstubAllGlobals();
});

describe('theme select', () => {
  it('Dark sets data-theme and persists the choice', () => {
    stubMatchMedia(false);
    mount();
    expect(theme()).toBe('light');
    choose('dark');
    expect(theme()).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });

  it('Light forces light even when the system is dark', () => {
    stubMatchMedia(true);
    mount();
    expect(theme()).toBe('dark');
    choose('light');
    expect(theme()).toBe('light');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
  });

  it('Auto follows system changes; Light ignores them', () => {
    const mq = stubMatchMedia(true);
    mount();
    expect(theme()).toBe('dark');
    mq.setDark(false);
    expect(theme()).toBe('light');
    mq.setDark(true);
    expect(theme()).toBe('dark');
    expect(mq.listeners.size).toBe(1);
    choose('light');
    mq.setDark(false);
    mq.setDark(true);
    expect(theme()).toBe('light');
    expect(useUiStore.getState().systemDark).toBe(true);
    choose('auto');
    expect(theme()).toBe('dark');
    stop?.();
    stop = undefined;
    expect(mq.remove).toHaveBeenCalled();
    expect(mq.listeners.size).toBe(0);
  });

  it('applies a theme change from another tab and does not write back', () => {
    stubMatchMedia(false);
    mount();
    const set = vi.spyOn(Storage.prototype, 'setItem');
    localStorage.setItem(THEME_KEY, 'dark');
    set.mockClear();
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: THEME_KEY,
          newValue: 'dark',
          storageArea: localStorage,
        }),
      );
    });
    expect(theme()).toBe('dark');
    expect(useUiStore.getState().themePref).toBe('dark');
    expect(screen.getByTestId('theme-select')).toHaveValue('dark');
    expect(set).not.toHaveBeenCalled();
    // key null (storage cleared) reads as auto
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: localStorage }));
    });
    expect(useUiStore.getState().themePref).toBe('auto');
    expect(theme()).toBe('light');
    // other keys and other storage areas are ignored
    localStorage.setItem(THEME_KEY, 'dark');
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'rp.helpers', storageArea: localStorage }),
      );
      window.dispatchEvent(
        new StorageEvent('storage', { key: THEME_KEY, storageArea: sessionStorage }),
      );
    });
    expect(useUiStore.getState().themePref).toBe('auto');
  });

  it('does not throw without matchMedia', () => {
    expect(typeof window.matchMedia).not.toBe('function');
    expect(() => mount()).not.toThrow();
    expect(theme()).toBe('light');
    choose('dark');
    expect(theme()).toBe('dark');
    choose('auto');
    expect(theme()).toBe('light');
  });
});
