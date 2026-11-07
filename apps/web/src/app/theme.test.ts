import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyTheme,
  loadThemePref,
  resolveTheme,
  saveThemePref,
  systemPrefersDark,
  THEME_KEY,
  VIEWPORT_BG,
  type ThemePref,
} from './theme';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('resolveTheme', () => {
  const cases: [ThemePref, boolean, 'light' | 'dark'][] = [
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['auto', false, 'light'],
    ['auto', true, 'dark'],
  ];
  it.each(cases)('pref %s, system dark %s gives %s', (pref, dark, expected) => {
    expect(resolveTheme(pref, dark)).toBe(expected);
  });
});

describe('theme preference storage', () => {
  it.each(['light', 'dark', 'auto'] as const)('loads a stored %s', (v) => {
    localStorage.setItem(THEME_KEY, v);
    expect(loadThemePref()).toBe(v);
  });
  it('falls back to auto for garbage or nothing', () => {
    expect(loadThemePref()).toBe('auto');
    localStorage.setItem(THEME_KEY, 'purple');
    expect(loadThemePref()).toBe('auto');
  });
  it('falls back to auto when getItem throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadThemePref()).toBe('auto');
  });
  it('saves, and swallows a throwing setItem', () => {
    saveThemePref('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => saveThemePref('light')).not.toThrow();
  });
});

describe('applyTheme', () => {
  it('sets the dataset and colorScheme on <html>', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    applyTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });
});

describe('systemPrefersDark', () => {
  it('is false without matchMedia', () => {
    expect(systemPrefersDark()).toBe(false);
  });
});

describe('viewport background', () => {
  it('keeps the light colour and uses a different one for dark', () => {
    expect(VIEWPORT_BG.light).toBe('#dfe3e8');
    expect(VIEWPORT_BG.dark).not.toBe(VIEWPORT_BG.light);
  });
});

describe('index.html', () => {
  it('uses the same storage key as the app', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    expect(html).toContain(THEME_KEY);
    expect(html).toContain('name="color-scheme"');
  });
});

describe('styles.css variables', () => {
  const css = readFileSync(resolve(__dirname, '../styles.css'), 'utf8');
  const block = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    expect(start).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };
  const decls = (body: string) =>
    [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!] as const);

  it('has no custom property that references itself', () => {
    const all = [...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)];
    expect(all.length).toBeGreaterThan(0);
    for (const m of all) {
      expect(m[2]!, `${m[1]} references itself`).not.toContain(`var(${m[1]}`);
    }
  });

  it('defines every dark variable in :root too', () => {
    const light = new Set(decls(block(':root')).map(([k]) => k));
    const dark = decls(block(":root[data-theme='dark']")).map(([k]) => k);
    expect(dark.length).toBeGreaterThan(0);
    for (const k of dark) expect(light.has(k), `${k} missing from :root`).toBe(true);
  });
});
