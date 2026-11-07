import { useProjectStore } from '../store/projectStore';
import { HoverMenu, useCloseMenu } from './HoverMenu';

/** The newest entries listed; older ones stay reachable by undo. */
export const HISTORY_ROWS = 100;

function Rows() {
  const close = useCloseMenu();
  const history = useProjectStore((s) => s.history);
  const { entries, cursor } = history;
  const rows = entries.slice(-HISTORY_ROWS).reverse();
  // The state before the first entry can be restored only while that entry is still kept.
  const startReachable = entries.length === 0 || entries[0]!.seq <= 1;
  const go = (seq: number) => {
    useProjectStore.getState().jumpTo(seq);
    close();
  };
  const row = (seq: number, label: string) => (
    <li key={seq}>
      <button
        type="button"
        data-testid={`history-row-${seq}`}
        data-redo={seq > cursor}
        aria-current={seq === cursor ? 'step' : undefined}
        onClick={() => go(seq)}
      >
        {label}
      </button>
    </li>
  );
  return (
    <ul className="history-list">
      {rows.map((e) => row(e.seq, e.label))}
      {startReachable && row(0, 'Start')}
    </ul>
  );
}

/** A clock button between Undo and Redo that lists the history and jumps to any entry. */
export function HistoryMenu() {
  return (
    <HoverMenu
      label={
        <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor">
          <circle cx="8" cy="8" r="6.25" strokeWidth="1.5" />
          <path d="M8 4.5V8l2.5 1.5" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      }
      buttonLabel="History"
      buttonTitle="History"
      buttonTestId="history-menu"
      panelLabel="History"
      panelTestId="history-panel"
    >
      <Rows />
    </HoverMenu>
  );
}
