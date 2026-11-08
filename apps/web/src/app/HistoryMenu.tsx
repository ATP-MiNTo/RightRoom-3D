import { Fragment } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  dayHeading,
  dayKey,
  formatHistoryRow,
  formatTime,
  liveNamesOf,
} from '../store/historyFormat';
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
  // Names are read for the listed rows only, as one shallow-compared map of the ids they need.
  const live = useProjectStore(useShallow((s) => liveNamesOf(rows, s.project, s.derived)));
  const now = new Date();
  return (
    <ul className="history-list">
      {rows.map((e, i) => {
        const header = i === 0 || dayKey(e.at) !== dayKey(rows[i - 1]!.at);
        const { text, title } = formatHistoryRow(e, live);
        return (
          <Fragment key={e.seq}>
            {header && (
              <li className="history-day" data-testid="history-day">
                {dayHeading(e.at, now)}
              </li>
            )}
            <li>
              <button
                type="button"
                data-testid={`history-row-${e.seq}`}
                data-redo={e.seq > cursor}
                aria-current={e.seq === cursor ? 'step' : undefined}
                title={title}
                onClick={() => go(e.seq)}
              >
                <span className="history-text">{text}</span>
                <time className="history-time" dateTime={e.at}>
                  {formatTime(e.at)}
                </time>
              </button>
            </li>
          </Fragment>
        );
      })}
      {startReachable && (
        <li>
          <button
            type="button"
            data-testid="history-row-0"
            data-redo={0 > cursor}
            aria-current={cursor === 0 ? 'step' : undefined}
            onClick={() => go(0)}
          >
            Start
          </button>
        </li>
      )}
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
