import { useEffect } from 'react';
import { useProjectStore } from '../store/projectStore';
import { flushSave } from './bootstrap';
import { dismissOfflineReady, dismissUpdate, reloadToUpdate, usePwa } from './pwa';

/** How long the "ready for offline use" message stays before it hides itself. */
export const OFFLINE_READY_MS = 6000;

const reload = () =>
  void reloadToUpdate(flushSave, () => useProjectStore.getState().saveStatus !== 'error');

/**
 * The desktop shell's service worker notices, beside the storage notices: "A new version is
 * ready" with Reload (saves first) and Dismiss (for the session), and a one-time quiet
 * "ready for offline use" message after the first install. Nothing otherwise.
 */
export function PwaNotices() {
  const updateReady = usePwa((s) => s.updateReady && !s.updateDismissed);
  const blocked = usePwa((s) => s.updateBlocked);
  const offlineReady = usePwa((s) => s.offlineReady);
  useEffect(() => {
    if (!offlineReady) return;
    const t = setTimeout(dismissOfflineReady, OFFLINE_READY_MS);
    return () => clearTimeout(t);
  }, [offlineReady]);
  return (
    <>
      {updateReady && (
        <div className="guard-notice shell-notice" role="status" data-testid="update-notice">
          <span>
            {blocked
              ? 'A new version is ready, but your latest changes could not be saved, so the app did not reload.'
              : 'A new version is ready. Reload to update.'}
          </span>
          <button type="button" data-testid="update-notice-reload" onClick={reload}>
            Reload
          </button>
          <button
            type="button"
            className="guard-notice-close"
            aria-label="Dismiss"
            data-testid="update-notice-dismiss"
            onClick={dismissUpdate}
          >
            ×
          </button>
        </div>
      )}
      {offlineReady && !updateReady && (
        <p className="shell-notice offline-ready" role="status" data-testid="offline-ready">
          App ready for offline use.
        </p>
      )}
    </>
  );
}

/** The phone sidebar's short update line; nothing unless a new version waits. */
export function PwaUpdateLine() {
  const updateReady = usePwa((s) => s.updateReady && !s.updateDismissed);
  if (!updateReady) return null;
  return (
    <p className="site-summary" data-testid="update-line">
      New version ready.{' '}
      <button type="button" data-testid="update-line-reload" onClick={reload}>
        Reload
      </button>
    </p>
  );
}
