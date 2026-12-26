import { useEffect, useState, type CSSProperties } from 'react';
import type { UpdateController } from './update-controller';
import { percentOf, useUpdate, type UpdateUiState } from './update-store';

export const UNSUPPORTED_NOTICE =
  "This build doesn't update itself. Install a release to get updates.";
export const NOTICE_MS = 10_000;

export const CHECK_ICON = 'M5 12.5l4.5 4.5L19 7.5';

const ICONS = {
  check: 'M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5',
  checking: 'M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5',
  uptodate: CHECK_ICON,
  failed: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5v5.5M12 16.5h.01',
  ready: 'M12 5v14M6 13l6 6 6-6',
  downloading: null,
  deferred: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2',
  installing: null,
};

const LABELS: Record<keyof typeof ICONS, string> = {
  check: 'Check for updates',
  checking: 'Checking…',
  uptodate: 'Up to date',
  failed: "Couldn't check",
  ready: 'Update ready',
  downloading: 'Downloading',
  deferred: 'Updates on next start',
  installing: 'Installing…',
};

export function pillKind(s: UpdateUiState): keyof typeof ICONS {
  const quiet = s.state === 'idle' || s.state === 'none' || s.state === 'error';
  if (quiet && s.flash !== 'none') return s.flash;
  switch (s.state) {
    case 'checking':
      return 'checking';
    case 'available':
      return 'ready';
    case 'ready':
      return s.countdown === null ? 'ready' : 'installing';
    case 'downloading':
    case 'deferred':
    case 'installing':
      return s.state;
    default:
      return 'check';
  }
}

export function Icon({ path, className }: { path: string; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

/** The footer pill beside the version: check by hand, or open the update dialog. */
export function UpdatePill({ controller }: { controller: UpdateController }) {
  const kind = useUpdate(pillKind);
  const version = useUpdate((s) => s.latest ?? '');
  const supported = useUpdate((s) => s.supported);
  const percent = useUpdate((s) => (s.state === 'downloading' ? percentOf(s.progress) : null));
  const [notice, setNotice] = useState(false);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(false), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);

  const full: Record<keyof typeof ICONS, string> = {
    check: 'Check for updates',
    checking: 'Checking for updates',
    uptodate: 'Up to date',
    failed: "Couldn't check for updates",
    ready: `Update ready: version ${version}`,
    downloading: `Downloading update: version ${version}`,
    deferred: `Update installs on next start: version ${version}`,
    installing: 'Installing update',
  };
  const busy = kind === 'checking' || kind === 'downloading' || kind === 'installing';
  const path = ICONS[kind];

  const onClick = () => {
    const s = useUpdate.getState();
    if (s.supported === false) {
      setNotice(true);
      return;
    }
    if (s.state === 'idle' || s.state === 'none' || s.state === 'error') {
      if (s.flash === 'none') controller.checkNow();
    } else if (s.state !== 'checking') {
      s.setDialogOpen(true);
    }
  };

  return (
    <span className="update-area">
      {notice && supported === false && (
        <span className="update-unsupported" role="status">
          {UNSUPPORTED_NOTICE}
        </span>
      )}
      <button
        type="button"
        className={`update-pill is-${kind}`}
        data-testid="update-pill"
        aria-haspopup="dialog"
        aria-label={full[kind]}
        aria-busy={busy || undefined}
        style={
          kind === 'downloading' ? ({ '--fill': `${percent ?? 0}%` } as CSSProperties) : undefined
        }
        onClick={onClick}
      >
        {path && <Icon path={path} className={kind === 'checking' ? 'is-spin' : ''} />}
        <span>
          {kind === 'downloading' && percent !== null ? `Downloading ${percent}%` : LABELS[kind]}
        </span>
      </button>
    </span>
  );
}
