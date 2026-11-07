import { readLocal, writeLocal } from '../persistence/localPrefs';

export type ThemePref = 'light' | 'dark' | 'auto';
export type Theme = 'light' | 'dark';

/** localStorage key. Must match the inline script in index.html. */
export const THEME_KEY = 'rp.theme';

export const DARK_QUERY = '(prefers-color-scheme: dark)';

/** 3D viewport clear colour per theme. The room lighting is not affected. */
export const VIEWPORT_BG: Record<Theme, string> = {
  light: '#dfe3e8',
  dark: '#2b3139',
};

export function isThemePref(v: unknown): v is ThemePref {
  return v === 'light' || v === 'dark' || v === 'auto';
}

export function loadThemePref(): ThemePref {
  return readLocal<ThemePref>(THEME_KEY, (raw) => (isThemePref(raw) ? raw : 'auto'), 'auto');
}

export function saveThemePref(pref: ThemePref): void {
  writeLocal(THEME_KEY, pref);
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): Theme {
  if (pref === 'auto') return systemDark ? 'dark' : 'light';
  return pref;
}

export function systemPrefersDark(): boolean {
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
}

/** The resolved theme, derived from the two stored inputs. */
export function selectTheme(s: { themePref: ThemePref; systemDark: boolean }): Theme {
  return resolveTheme(s.themePref, s.systemDark);
}
