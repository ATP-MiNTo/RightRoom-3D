import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme } from '../app/themeSync';
import {
  isThemePref,
  loadThemePref,
  resolveTheme,
  saveThemePref,
  selectTheme,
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

describe('selectTheme', () => {
  it('derives the theme from the preference and the system', () => {
    expect(selectTheme({ themePref: 'auto', systemDark: true })).toBe('dark');
    expect(selectTheme({ themePref: 'light', systemDark: true })).toBe('light');
  });
});

describe('index.html', () => {
  const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
  it('uses the same storage key as the app', () => {
    expect(html).toContain(THEME_KEY);
    expect(html).toContain('name="color-scheme"');
  });

  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  type Media = 'dark' | 'light' | 'absent' | 'throws';
  const prefs: (string | null)[] = ['light', 'dark', 'auto', 'purple', null];
  const rows: { storage: 'ok' | 'throws'; media: Media }[] = [];
  for (const storage of ['ok', 'throws'] as const)
    for (const media of ['dark', 'light', 'absent', 'throws'] as const)
      rows.push({ storage, media });

  const run = (pref: string | null, storage: 'ok' | 'throws', media: Media) => {
    const root = document.documentElement;
    root.removeAttribute('data-theme');
    root.style.removeProperty('color-scheme');
    const store = {
      getItem: () => {
        if (storage === 'throws') throw new Error('blocked');
        return pref;
      },
    };
    const mm = (): unknown => {
      if (media === 'throws') throw new Error('no media');
      return { matches: media === 'dark' };
    };
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const fn = new Function('localStorage', 'matchMedia', 'document', script!);
    (fn as (...a: unknown[]) => void)(store, media === 'absent' ? undefined : mm, document);
    return root;
  };

  it('has a classic inline script', () => {
    expect(script).toBeTruthy();
  });

  for (const { storage, media } of rows) {
    it.each(prefs)(`storage ${storage}, matchMedia ${media}, stored %s`, (pref) => {
      const stored = storage === 'throws' ? null : pref;
      const systemDark = media === 'dark';
      const expected = resolveTheme(isThemePref(stored) ? stored : 'auto', systemDark);
      const root = run(pref, storage, media);
      expect(root.dataset.theme).toBe(expected);
      expect(root.style.getPropertyValue('color-scheme')).toBe(expected);
    });
  }
});

describe('styles.css variables', () => {
  const css = readFileSync(resolve(__dirname, '../styles.css'), 'utf8');
  /** Body of the rule that starts at `opener`, read with balanced braces. */
  const block = (opener: string) => {
    const start = css.indexOf(opener);
    expect(start, `${opener} not found`).toBeGreaterThanOrEqual(0);
    const open = css.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
    }
    throw new Error(`unbalanced braces after ${opener}`);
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
    const light = new Set(decls(block(':root {')).map(([k]) => k));
    const dark = decls(block(":root[data-theme='dark'] {")).map(([k]) => k);
    expect(dark.length).toBeGreaterThan(0);
    for (const k of dark) expect(light.has(k), `${k} missing from :root`).toBe(true);
  });

  it('repeats the dark values in the system query fallback', () => {
    const media = block('@media (prefers-color-scheme: dark) {');
    expect(media).toContain(":root:not([data-theme='light'])");
    const fallback = Object.fromEntries(decls(block(":root:not([data-theme='light']) {")));
    const explicit = Object.fromEntries(decls(block(":root[data-theme='dark'] {")));
    expect(Object.keys(explicit).length).toBeGreaterThan(0);
    expect(fallback).toEqual(explicit);
  });
});

describe('danger button colour', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../styles.css'), 'utf8');

  it('defines --danger-strong as #EC5353 in the light, dark and system-dark blocks', () => {
    expect([...css.matchAll(/--danger-strong:\s*([^;]+);/g)].map((m) => m[1])).toEqual([
      '#ec5353',
      '#ec5353',
      '#ec5353',
    ]);
  });

  it('paints .danger-button with it', () => {
    const rule = css.match(/button\.danger-button\s*\{([^}]*)\}/)![1]!;
    expect(rule).toContain('background: var(--danger-strong)');
  });
});
