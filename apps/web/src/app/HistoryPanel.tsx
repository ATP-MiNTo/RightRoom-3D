import { Fragment, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { findEntry, revertBlockers } from '../store/history';
import {
  dayHeading,
  dayKey,
  formatHistoryRow,
  formatTime,
  liveNamesOf,
} from '../store/historyFormat';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

/** Rows shown at first and added by each "Show older". */
export const HISTORY_PAGE = 100;

const store = () => useProjectStore.getState();

function revert(seq: number) {
  if (!store().revertEntry(seq)) {
    useUiStore
      .getState()
      .setMessage('Could not revert this change: it would leave the plan inconsistent.');
  }
}

/**
 * The History log: every kept entry, newest first under day headers, each with Revert (undo just
 * that change) and Restore (bring the whole project back to the state right after it). Both are
 * recorded as new entries. Desktop only; opened from the toolbar.
 */
export default function HistoryPanel({ onClose }: { onClose: () => void }) {
  const [limit, setLimit] = useState(HISTORY_PAGE);
  const history = useProjectStore((s) => s.history);
  const { entries, cursor } = history;
  const rows = useMemo(() => entries.slice(-limit).reverse(), [entries, limit]);
  const lowest = rows.at(-1)?.seq ?? 0;
  // One pass over the listed entries finds what blocks each revert; it reruns only on a change
  // to the log or the cursor.
  const blockers = useMemo(
    () => revertBlockers(entries, cursor, lowest),
    [entries, cursor, lowest],
  );
  const live = useProjectStore(useShallow((s) => liveNamesOf(rows, s.project, s.derived)));
  const startReachable = entries.length === 0 || entries[0]!.seq <= 1;
  const now = new Date();

  return (
    <div
      className="dialog history-log"
      role="dialog"
      aria-label="History log"
      data-testid="history-log-panel"
    >
      <h3>History</h3>
      {rows.length === 0 && <p className="hint">No changes yet.</p>}
      <ul className="history-log-list">
        {rows.map((e, i) => {
          const header = i === 0 || dayKey(e.at) !== dayKey(rows[i - 1]!.at);
          const { text, title } = formatHistoryRow(e, live);
          const redo = e.seq > cursor;
          const blockerSeq = blockers.get(e.seq);
          const blocker = blockerSeq === undefined ? undefined : findEntry(history, blockerSeq);
          const blockedBy = blocker ? formatHistoryRow(blocker, live).text : null;
          const revertNote = redo
            ? 'Undone changes cannot be reverted'
            : blockedBy
              ? `Blocked by a later change: ${blockedBy}`
              : 'Undo just this change';
          const restoreNote =
            e.seq === cursor
              ? 'The project is at this point'
              : redo
                ? 'Use Redo or the History menu to go forward'
                : 'Bring the whole project back to this point';
          return (
            <Fragment key={e.seq}>
              {header && (
                <li className="history-day" data-testid="history-log-day">
                  {dayHeading(e.at, now)}
                </li>
              )}
              <li
                className="history-log-row"
                data-testid={`history-log-row-${e.seq}`}
                data-redo={redo}
                aria-current={e.seq === cursor ? 'step' : undefined}
              >
                <span className="history-text" title={title}>
                  {text}
                  {blockedBy && !redo && (
                    <small className="history-blocked" data-testid={`history-blocked-${e.seq}`}>
                      Blocked by: {blockedBy}
                    </small>
                  )}
                </span>
                <time className="history-time" dateTime={e.at}>
                  {formatTime(e.at)}
                </time>
                <button
                  type="button"
                  data-testid={`history-revert-${e.seq}`}
                  disabled={redo || !!blockedBy}
                  title={revertNote}
                  onClick={() => revert(e.seq)}
                >
                  Revert
                </button>
                <button
                  type="button"
                  data-testid={`history-restore-${e.seq}`}
                  disabled={e.seq >= cursor}
                  title={restoreNote}
                  onClick={() => store().restoreTo(e.seq)}
                >
                  Restore
                </button>
              </li>
            </Fragment>
          );
        })}
        {rows.length === entries.length && startReachable && rows.length > 0 && (
          <li
            className="history-log-row"
            data-testid="history-log-row-0"
            aria-current={cursor === 0 ? 'step' : undefined}
          >
            <span className="history-text">Start</span>
            <button
              type="button"
              data-testid="history-restore-0"
              disabled={cursor === 0}
              title="Bring the whole project back to before the first change"
              onClick={() => store().restoreTo(0)}
            >
              Restore
            </button>
          </li>
        )}
      </ul>
      <div className="history-log-actions">
        {entries.length > rows.length && (
          <button
            type="button"
            data-testid="history-log-more"
            onClick={() => setLimit((n) => n + HISTORY_PAGE)}
          >
            Show older
          </button>
        )}
        <button type="button" data-testid="history-log-close" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
