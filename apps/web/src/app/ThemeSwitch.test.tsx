import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useUiStore } from '../store/uiStore';
import { Toolbar } from './Toolbar';
import { THEME_KEY } from './theme';
import { useThemeSync } from './useThemeSync';

function Harness() {
  useThemeSync();
  return <Toolbar onProjects={() => undefined} onLibrary={() => undefined} />;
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
  useUiStore.setState({ themePref: 'auto', theme: 'light' });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('theme select', () => {
  it('Dark sets data-theme and persists the choice', () => {
    stubMatchMedia(false);
    render(<Harness />);
    expect(theme()).toBe('light');
    choose('dark');
    expect(theme()).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });

  it('Light forces light even when the system is dark', () => {
    stubMatchMedia(true);
    render(<Harness />);
    expect(theme()).toBe('dark');
    choose('light');
    expect(theme()).toBe('light');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
  });

  it('Auto follows system changes and stops listening for Light', () => {
    const mq = stubMatchMedia(true);
    render(<Harness />);
    expect(theme()).toBe('dark');
    mq.setDark(false);
    expect(theme()).toBe('light');
    mq.setDark(true);
    expect(theme()).toBe('dark');
    expect(mq.listeners.size).toBe(1);
    choose('light');
    expect(mq.remove).toHaveBeenCalled();
    expect(mq.listeners.size).toBe(0);
    mq.setDark(false);
    mq.setDark(true);
    expect(theme()).toBe('light');
  });

  it('does not throw without matchMedia', () => {
    expect(typeof window.matchMedia).not.toBe('function');
    expect(() => render(<Harness />)).not.toThrow();
    expect(theme()).toBe('light');
    choose('dark');
    expect(theme()).toBe('dark');
    choose('auto');
    expect(theme()).toBe('light');
  });
});
