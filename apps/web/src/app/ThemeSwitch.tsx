import type { ReactNode } from 'react';
import { useUiStore } from '../store/uiStore';
import type { ThemePref } from '../store/theme';

const SUN = (
  <svg
    viewBox="0 0 16 16"
    width="16"
    height="16"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
  >
    <circle cx="8" cy="8" r="3" strokeWidth="1.5" />
    <path
      d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

const MOON = (
  <svg
    viewBox="0 0 16 16"
    width="16"
    height="16"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
  >
    <path
      d="M13 9.6A5.5 5.5 0 0 1 6.4 3a5.5 5.5 0 1 0 6.6 6.6Z"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

const THEMES: { pref: ThemePref; title: string; label: string; icon?: ReactNode }[] = [
  { pref: 'light', title: 'Light theme', label: 'Light', icon: SUN },
  { pref: 'auto', title: 'Follow the system theme', label: 'Auto (follow system)' },
  { pref: 'dark', title: 'Dark theme', label: 'Dark', icon: MOON },
];

/** The Light, Auto and Dark buttons; the choice is stored per device. */
export function ThemeSwitch() {
  const themePref = useUiStore((s) => s.themePref);
  return (
    <div className="theme-switch" role="group" aria-label="Theme" data-testid="theme-select">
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
