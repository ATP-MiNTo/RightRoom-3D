import type { ReactNode } from 'react';
import { useUiStore } from '../store/uiStore';
import type { ThemePref } from '../store/theme';
import { MoonIcon, SunIcon } from './icons';

const THEMES: { pref: ThemePref; title: string; label: string; icon?: ReactNode }[] = [
  { pref: 'light', title: 'Light theme', label: 'Light', icon: <SunIcon /> },
  { pref: 'auto', title: 'Follow the system theme', label: 'Auto (follow system)' },
  { pref: 'dark', title: 'Dark theme', label: 'Dark', icon: <MoonIcon /> },
];

/** The Light, Auto and Dark buttons; the choice is stored per device. */
export function ThemeSwitch() {
  const themePref = useUiStore((s) => s.themePref);
  return (
    <div
      className="theme-switch segmented"
      role="group"
      aria-label="Theme"
      data-testid="theme-select"
    >
      {THEMES.map(({ pref, title, label, icon }) => (
        <button
          type="button"
          key={pref}
          data-testid={`theme-${pref}`}
          aria-pressed={themePref === pref}
          aria-label={label}
          title={title}
          onClick={() => useUiStore.getState().setThemePref(pref)}
        >
          {icon ?? 'Auto'}
        </button>
      ))}
    </div>
  );
}
