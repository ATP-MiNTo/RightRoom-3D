import { useEffect } from 'react';
import { useUiStore } from '../store/uiStore';

/** How long the notice stays before it hides by itself, in ms. */
export const GUARD_NOTICE_MS = 8000;

/**
 * Over the 3D view, after the frame guard lowered the quality level: says so, and offers to keep
 * the higher level for the rest of the session. It hides after `GUARD_NOTICE_MS`; the lowered level
 * stays until the user chooses one.
 */
export function QualityGuardNotice() {
  const level = useUiStore((s) => s.guardNotice);
  const chosen = useUiStore((s) => s.quality);
  useEffect(() => {
    if (level === null) return;
    const t = setTimeout(() => useUiStore.getState().dismissGuardNotice(), GUARD_NOTICE_MS);
    return () => clearTimeout(t);
  }, [level]);
  if (level === null) return null;
  return (
    <div className="guard-notice" role="status" data-testid="quality-guard-notice">
      <span>Quality lowered to {level} to keep the view smooth.</span>
      <button
        type="button"
        data-testid="quality-guard-keep"
        onClick={() => useUiStore.getState().keepQuality()}
      >
        Keep {chosen}
      </button>
      <button
        type="button"
        className="guard-notice-close"
        aria-label="Dismiss"
        data-testid="quality-guard-dismiss"
        onClick={() => useUiStore.getState().dismissGuardNotice()}
      >
        ×
      </button>
    </div>
  );
}
