import { isTauri } from '@tauri-apps/api/core';
import { lazy, Suspense } from 'react';

// The updater exists only in the desktop app, so nothing of it loads in the browser.
const DesktopUpdates = lazy(() => import('./DesktopUpdates'));
const DailyCheckRow = lazy(() => import('./DailyCheckRow'));

/** The footer's update pill and its dialogs; nothing in the browser. */
export function UpdateSlot() {
  if (!isTauri()) return null;
  return (
    <Suspense fallback={null}>
      <DesktopUpdates />
    </Suspense>
  );
}

/** The "Check for updates daily" switch; nothing in the browser. */
export function DailyCheckSlot() {
  if (!isTauri()) return null;
  return (
    <Suspense fallback={null}>
      <DailyCheckRow />
    </Suspense>
  );
}
