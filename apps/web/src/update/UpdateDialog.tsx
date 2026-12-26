import { useEffect, useRef, type CSSProperties } from 'react';
import { Modal } from '../app/Modal';
import type { UpdateEntry } from './update-client';
import type { UpdateController } from './update-controller';
import { CHECK_ICON, Icon } from './UpdatePill';
import { percentOf, useUpdate, type UpdateUiState } from './update-store';

type View =
  | 'none'
  | 'available'
  | 'downloading-now'
  | 'downloading-next'
  | 'countdown'
  | 'deferred'
  | 'installing';

function viewOf(s: UpdateUiState): View {
  switch (s.state) {
    case 'available':
      return 'available';
    case 'ready':
      return s.countdown === null ? 'available' : 'countdown';
    case 'downloading':
      return s.mode === 'next' ? 'downloading-next' : 'downloading-now';
    case 'deferred':
    case 'installing':
      return s.state;
    default:
      return 'none';
  }
}

const MB = 1_000_000;
const megabytes = (bytes: number): string => (bytes / MB).toFixed(1);

function speedText(bytesPerSecond: number): string {
  if (bytesPerSecond <= 0) return '';
  return bytesPerSecond >= MB
    ? `${megabytes(bytesPerSecond)} MB/s`
    : `${Math.round(bytesPerSecond / 1000)} KB/s`;
}

/** The notes of every release between two versions, as plain text. */
function Notes({ label, entries }: { label: string; entries: readonly UpdateEntry[] }) {
  return (
    <div className="update-notes" tabIndex={0} role="region" aria-label={label}>
      {entries.length === 0 && (
        <p className="hint">No release notes are available for this update.</p>
      )}
      {entries.map((entry) => (
        <section key={entry.version}>
          <h3 className="update-entry-title">
            <span>v{entry.version}</span>
            {entry.date && <span className="update-date">{entry.date}</span>}
          </h3>
          {entry.groups.map((group, g) => (
            <div key={g}>
              <h4 className="update-group">{group.title}</h4>
              <ul className="update-items">
                {group.items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function Progress({ next }: { next: boolean }) {
  const progress = useUpdate((s) => s.progress);
  const speed = speedText(useUpdate((s) => s.speed));
  const percent = percentOf(progress);
  const verb = next ? 'For next start' : 'Downloading';
  const left = percent === null ? verb : `${verb} ${percent}%`;
  const done = megabytes(progress?.done ?? 0);
  const total = progress?.total ?? null;
  const amount = total === null ? `${done} MB` : `${done} / ${megabytes(total)} MB`;
  return (
    <div
      className="update-bar"
      role="progressbar"
      aria-label="Download progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent ?? undefined}
      aria-valuetext={left}
      style={{ '--p': `${percent ?? 0}%` } as CSSProperties}
    >
      <span className="update-bar-fill" aria-hidden="true" />
      <span className="update-bar-left">{left}</span>
      <span className="update-bar-right">{speed ? `${amount} · ${speed}` : amount}</span>
    </div>
  );
}

/** Opened and closed through `dialogOpen` in the store. */
export function UpdateDialog({ controller }: { controller: UpdateController }) {
  const modal = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const view = useUpdate(viewOf);
  const open = useUpdate((s) => s.dialogOpen);
  const latest = useUpdate((s) => s.latest);
  const entries = useUpdate((s) => s.entries);
  const installable = useUpdate((s) => s.installable);
  const saving = useUpdate((s) => s.saving);
  const message = useUpdate((s) => s.message);
  const countdown = useUpdate((s) => s.countdown);
  const locked = view === 'countdown' || view === 'installing';

  useEffect(() => {
    const el = modal.current;
    if (!el) return;
    // nothing left to decide (a later check found nothing): close
    if (!open || view === 'none') {
      if (el.open) el.close();
      if (open) useUpdate.getState().setDialogOpen(false);
      return;
    }
    if (!el.open) {
      const active = document.activeElement;
      trigger.current = active instanceof HTMLElement && active !== document.body ? active : null;
      el.showModal();
    } else if (el.contains(document.activeElement)) {
      return;
    }
    // a control that went away took the focus with it
    const first =
      el.querySelector<HTMLElement>('[data-first]:not(:disabled)') ??
      el.querySelector<HTMLElement>('.update-notes');
    first?.focus();
  }, [open, view, saving]);

  const onClose = () => {
    useUpdate.getState().setDialogOpen(false);
    const target = trigger.current?.isConnected
      ? trigger.current
      : document.querySelector<HTMLElement>('.update-pill');
    trigger.current = null;
    target?.focus();
  };
  const close = () => modal.current?.close();

  const offer = view === 'available';
  const downloading = view === 'downloading-now' || view === 'downloading-next';
  const primary = (offer && installable) || view === 'deferred' || view === 'installing';
  const status =
    view === 'installing'
      ? 'Installing. The app restarts when it is done.'
      : view === 'deferred' && message === ''
        ? 'Downloaded. It installs the next time the app starts.'
        : offer || view === 'deferred'
          ? message
          : '';

  return (
    <Modal modal={modal} labelledBy="update-title" locked={locked} onClose={onClose}>
      <h2 className="update-title" id="update-title">
        {latest === null ? 'Update' : `Update to v${latest}`}
      </h2>
      <Notes label="Release notes" entries={entries} />
      <p className="hint update-status" role="status">
        {status}
      </p>
      <div className="modal-actions">
        {(offer || downloading || view === 'deferred') && (
          <button
            type="button"
            data-first={downloading || (offer && !installable) || undefined}
            onClick={close}
          >
            {view === 'downloading-now' ? 'Hide' : offer ? 'Later' : 'Close'}
          </button>
        )}
        {offer && installable && (
          <button
            type="button"
            onClick={() => {
              controller.defer();
              close();
            }}
          >
            Update on next start
          </button>
        )}
        {primary && (
          <button
            type="button"
            className="modal-primary"
            data-first
            disabled={view === 'installing' || saving}
            onClick={() => {
              const { state } = useUpdate.getState();
              if (state === 'available') controller.download();
              else if (state === 'ready') controller.startCountdown();
              else controller.install();
            }}
          >
            {view === 'installing'
              ? 'Installing…'
              : view === 'deferred'
                ? 'Restart and update now'
                : 'Update now'}
          </button>
        )}
        {downloading && <Progress next={view === 'downloading-next'} />}
        {view === 'countdown' && (
          // CSS swaps the two texts on hover and focus
          <button
            type="button"
            className="update-countdown"
            data-first
            aria-description="Cancels the update"
            onClick={() => controller.cancelCountdown()}
          >
            <span className="update-cd-wait">Installing and restarting in {countdown}…</span>
            <span className="update-cd-cancel">Cancel update ({countdown})</span>
          </button>
        )}
      </div>
    </Modal>
  );
}

/** "Updated to vX", shown once after an update installed itself. */
export function WhatsNewDialog({ controller }: { controller: UpdateController }) {
  const modal = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const whatsNew = useUpdate((s) => s.whatsNew);
  useEffect(() => {
    const el = modal.current;
    if (!el) return;
    if (!whatsNew) {
      if (el.open) el.close();
    } else if (!el.open) {
      el.showModal();
      close.current?.focus();
    }
  }, [whatsNew]);
  return (
    <Modal modal={modal} labelledBy="whats-new-title" onClose={() => controller.seen()}>
      <h2 className="update-title update-title-ok" id="whats-new-title">
        <Icon path={CHECK_ICON} />
        Updated to v{__APP_VERSION__}
      </h2>
      <Notes label="What is new" entries={whatsNew?.entries ?? []} />
      <div className="modal-actions">
        <button
          ref={close}
          type="button"
          className="modal-primary"
          onClick={() => modal.current?.close()}
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
