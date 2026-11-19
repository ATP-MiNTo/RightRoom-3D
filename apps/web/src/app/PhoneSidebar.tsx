import { useEffect, useId, useRef, useState } from 'react';
import { locateNearestCity } from '../lights/geolocate';
import { setSite } from '../lights/actions';
import { QualitySelect, SiteSummary } from './LightingMenu';
import { EnvLightToggle } from './SkyControls';
import { ThemeSwitch } from './ThemeSwitch';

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
 * switch, the theme and the lighting quality. It closes on the close button, on a tap outside and
 * on Escape, and focus goes into it on open and back to the button on close.
 */
export function PhoneSidebar() {
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) close.current?.focus();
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
            <div className="phone-drawer-head">
              <h2>Settings</h2>
              <button
                ref={close}
                type="button"
                data-testid="phone-drawer-close"
                aria-label="Close the settings sidebar"
                onClick={() => setOpen(false)}
              >
                Close
              </button>
            </div>
            <SiteSummary />
            <div className="phone-drawer-row">
              <EnvLightToggle />
            </div>
            <div className="phone-drawer-row">
              <span className="phone-drawer-label">Theme</span>
              <ThemeSwitch />
            </div>
            <div className="phone-drawer-row field">
              <QualitySelect label="L.Quality" />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
