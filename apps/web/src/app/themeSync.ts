import { useUiStore } from '../store/uiStore';
import {
  DARK_QUERY,
  loadThemePref,
  selectTheme,
  systemPrefersDark,
  THEME_KEY,
} from '../store/theme';
import type { Theme } from '../store/theme';

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

/**
 * Keeps <html> in step with the store: applies the resolved theme once and again whenever it
 * changes, follows the system scheme and picks up a choice made in another tab. Returns one cleanup.
 */
export function startThemeSync(): () => void {
  const ui = useUiStore;
  ui.getState().setSystemDark(systemPrefersDark());
  applyTheme(selectTheme(ui.getState()));
  const unsubscribe = ui.subscribe((s, prev) => {
    const theme = selectTheme(s);
    if (theme !== selectTheme(prev)) applyTheme(theme);
  });

  let mq: MediaQueryList | null = null;
  const onSystem = (e: MediaQueryListEvent) => ui.getState().setSystemDark(e.matches);
  try {
    if (typeof window.matchMedia === 'function') {
      mq = window.matchMedia(DARK_QUERY);
      mq.addEventListener('change', onSystem);
    }
  } catch {
    mq = null;
  }

  // Never writes back: the other tab already saved the value.
  const onStorage = (e: StorageEvent) => {
    try {
      if (e.storageArea !== localStorage || (e.key !== null && e.key !== THEME_KEY)) return;
    } catch {
      return;
    }
    ui.setState({ themePref: loadThemePref() });
  };
  window.addEventListener('storage', onStorage);

  return () => {
    unsubscribe();
    mq?.removeEventListener('change', onSystem);
    window.removeEventListener('storage', onStorage);
  };
}
