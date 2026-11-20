import { useEffect, useId, useRef, useState } from 'react';
import { locateNearestCity } from '../lights/geolocate';
import { setSite } from '../lights/actions';
import { AppVersion } from './AppVersion';
import { QualitySelect, SiteSummary } from './LightingMenu';
import { EnvLightToggle, SkyFields } from './SkyControls';
import { ThemeSwitch } from './ThemeSwitch';
import { PhoneDesigns } from './VariantControls';
import { StorageUsageLine } from './StorageNotices';
import { PwaUpdateLine } from './PwaNotices';

let located = false;

/** Forgets that the device was asked, for tests. */
export const resetLocated = (): void => {
  located = false;
};

/**
 * Picks the nearest listed city from the device position, the first time the sidebar opens in a
 * page load. Nothing changes when the position is off, denied or unsupported.
 */
function locateOnce(): void {
  if (located) return;
  located = true;
  void locateNearestCity().then((city) => {
    if (city) setSite({ lat: city.lat, lng: city.lng });
  });
}

/**
 * The phone's hamburger button and the drawer it opens over the 3D view: the Environment light
 * switch, the sun controls (mood, time, date), the theme, the lighting quality, the site, the
 * rooms' designs (switch and compare), the storage usage line and, at the bottom, the view-only note and the app version. It closes on its Settings header button, on
 * a tap outside and on Escape, and focus goes into it on open and back to the hamburger on close.
 */
export function PhoneSidebar() {
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const head = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) head.current?.focus();
    else if (wasOpen.current) button.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="phone-menu-button"
        data-testid="phone-menu"
        aria-label="Open the settings sidebar"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(true);
          locateOnce();
        }}
      >
        <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" stroke="currentColor">
          <path d="M2 3.5h12M2 8h12M2 12.5h12" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div className="phone-drawer-wrap">
          <button
            type="button"
            className="phone-backdrop"
            data-testid="phone-backdrop"
            aria-label="Close the settings sidebar"
            tabIndex={-1}
            onClick={() => setOpen(false)}
          />
          <aside id={id} className="phone-drawer" aria-label="Settings" data-testid="phone-drawer">
            <button
              ref={head}
              type="button"
              className="phone-drawer-head"
              data-testid="phone-drawer-close"
              aria-label="Settings, close menu"
              title="Close the settings sidebar"
              onClick={() => setOpen(false)}
            >
              <span>Settings</span>
              <svg
                viewBox="0 0 16 16"
                width="18"
                height="18"
                aria-hidden="true"
                stroke="currentColor"
              >
                <path
                  d="M10 3.5 5.5 8l4.5 4.5"
                  fill="none"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <div className="phone-drawer-row">
              <EnvLightToggle />
            </div>
            <SkyFields />
            <div className="phone-drawer-row">
              <span className="phone-drawer-label">Theme</span>
              <ThemeSwitch />
            </div>
            <div className="phone-drawer-row field">
              <QualitySelect label="L.Quality" />
            </div>
            <SiteSummary />
            <PhoneDesigns />
            <StorageUsageLine />
            <PwaUpdateLine />
            <div className="phone-drawer-foot">
              <p className="phone-status">View only on phones. Open on a larger screen to edit.</p>
              <AppVersion />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
