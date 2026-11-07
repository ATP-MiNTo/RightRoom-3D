import { useEffect } from 'react';
import { useUiStore } from '../store/uiStore';
import { applyTheme, DARK_QUERY, resolveTheme, systemPrefersDark } from './theme';

/** Keeps the resolved theme and <html> in step with the preference and, for auto, the system. */
export function useThemeSync(): void {
  const pref = useUiStore((s) => s.themePref);
  const theme = useUiStore((s) => s.theme);
  useEffect(() => {
    const set = (dark: boolean) => useUiStore.setState({ theme: resolveTheme(pref, dark) });
    set(systemPrefersDark());
    if (pref !== 'auto' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(DARK_QUERY);
    const onChange = (e: MediaQueryListEvent) => set(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [pref]);
  useEffect(() => applyTheme(theme), [theme]);
}
