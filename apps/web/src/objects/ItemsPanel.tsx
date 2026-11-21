import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { Id, Room, SceneObject } from '@rp/schema';
import { MessageBanner } from '../app/MessageBanner';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { inActiveVariant } from '../store/variants';

/** Height of a row in px; the windowed list relies on every row being the same height. */
export const ITEM_ROW_HEIGHT = 28;
/** More rows than this are windowed: only the rows in view are drawn. */
export const WINDOW_THRESHOLD = 200;
const WINDOW_HEIGHT = 320;
const OVERSCAN = 6;

export interface ItemRow {
  id: Id;
  name: string;
  kind: string;
  room: string;
  hidden: boolean;
  locked: boolean;
  /** 0 for a top-level object, 1 for a member listed under its group. */
  depth: 0 | 1;
  isGroup: boolean;
  expanded: boolean;
}

const byName = (a: SceneObject, b: SceneObject): number =>
  a.name.localeCompare(b.name, undefined, { numeric: true }) || a.id.localeCompare(b.id);

const kindLabel = (o: SceneObject): string =>
  o.childObjectIds ? 'Group' : o.kind.charAt(0).toUpperCase() + o.kind.slice(1);

/**
 * The flattened rows in display order: every top-level object of the rooms' active designs (and
 * every object outside a room) by name, with the members of an
 * expanded group (also by name) right after it. Objects inside a group appear only there.
 */
export function buildItemRows(
  objects: Readonly<Record<Id, SceneObject>>,
  rooms: Readonly<Record<Id, Room>>,
  expanded: ReadonlySet<Id>,
): ItemRow[] {
  // only the active design of each room is listed, like the plan and the 3D view draw it
  const all = Object.values(objects).filter((o) => inActiveVariant(rooms, o));
  const rows: ItemRow[] = [];
  const row = (o: SceneObject, depth: 0 | 1): ItemRow => ({
    id: o.id,
    name: o.name,
    kind: kindLabel(o),
    room: (o.roomId && rooms[o.roomId]?.name) || '',
    hidden: o.hidden,
    locked: o.locked,
    depth,
    isGroup: !!o.childObjectIds,
    expanded: !!o.childObjectIds && expanded.has(o.id),
  });
  for (const o of all.filter((x) => !x.groupId || !objects[x.groupId]).sort(byName)) {
    const r = row(o, 0);
    rows.push(r);
    if (r.expanded) {
      const members = (o.childObjectIds ?? []).flatMap((c) => (objects[c] ? [objects[c]] : []));
      for (const m of members.sort(byName)) rows.push(row(m, 1));
    }
  }
  return rows;
}

interface Mods {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

interface RowProps {
  id: Id;
  name: string;
  kind: string;
  room: string;
  hidden: boolean;
  locked: boolean;
  depth: 0 | 1;
  isGroup: boolean;
  expanded: boolean;
  selected: boolean;
  tabStop: boolean;
  onPick: (id: Id, mods: Mods) => void;
  onToggle: (id: Id) => void;
}

/** One row. It takes only plain values, so a row re-renders only when its own data changes. */
const Row = memo(function Row(p: RowProps) {
  return (
    <div
      role="treeitem"
      aria-level={p.depth + 1}
      aria-selected={p.selected}
      aria-expanded={p.isGroup ? p.expanded : undefined}
      tabIndex={p.tabStop ? 0 : -1}
      data-item-id={p.id}
      data-testid={`item-${p.id}`}
      className={`item-row${p.selected ? ' item-selected' : ''}${p.depth ? ' item-member' : ''}`}
      style={{ height: ITEM_ROW_HEIGHT }}
      onClick={(e: MouseEvent) => p.onPick(p.id, e)}
    >
      {p.isGroup ? (
        <button
          type="button"
          tabIndex={-1}
          className="item-toggle"
          aria-label={`${p.expanded ? 'Collapse' : 'Expand'} ${p.name}`}
          aria-expanded={p.expanded}
          data-testid={`item-toggle-${p.id}`}
          onClick={(e) => {
            e.stopPropagation();
            p.onToggle(p.id);
          }}
        >
          {p.expanded ? '▾' : '▸'}
        </button>
      ) : (
        <span className="item-toggle" aria-hidden="true" />
      )}
      <span className="item-name">{p.name}</span>
      <span className="item-kind">{p.kind}</span>
      <span className="item-room">{p.room}</span>
      {p.hidden && (
        <span className="item-flag" title="Hidden" data-testid={`item-hidden-${p.id}`}>
          hidden
        </span>
      )}
      {p.locked && (
        <span className="item-flag" title="Locked" data-testid={`item-locked-${p.id}`}>
          locked
        </span>
      )}
    </div>
  );
});

const NONE: readonly Id[] = [];

/**
 * Every object of the active designs as a list, hidden ones included. A click selects an
 * object, Ctrl or Cmd adds it to or takes it from the selection, and Shift selects the range
 * from the last plain click. It selects through the shared UI selection, so the plan, the 3D
 * view and the properties follow it.
 */
export function ItemsPanel() {
  const objects = useProjectStore((s) => s.project.objects);
  const rooms = useProjectStore((s) => s.project.rooms);
  // the single subscription to the selection; rows receive only a boolean from it
  const selectedIds = useUiStore(
    useShallow((s) => (s.selection.kind === 'object' ? s.selection.ids : NONE)),
  );
  const select = useUiStore((s) => s.select);
  const selectMany = useUiStore((s) => s.selectMany);
  const toggleSelect = useUiStore((s) => s.toggleSelect);

  const [expanded, setExpanded] = useState<ReadonlySet<Id>>(new Set());
  const [focusId, setFocusId] = useState<Id | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const anchor = useRef<Id | null>(null);
  const pendingFocus = useRef<Id | null>(null);
  const tree = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => buildItemRows(objects, rooms, expanded), [objects, rooms, expanded]);
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const onPick = useCallback(
    (id: Id, mods: Mods) => {
      const list = rowsRef.current;
      if (mods.ctrlKey || mods.metaKey) {
        toggleSelect('object', id);
      } else if (mods.shiftKey && anchor.current) {
        const from = list.findIndex((r) => r.id === anchor.current);
        const to = list.findIndex((r) => r.id === id);
        if (from < 0 || to < 0) {
          select('object', [id]);
          anchor.current = id;
        } else {
          const [lo, hi] = from < to ? [from, to] : [to, from];
          selectMany(
            'object',
            list.slice(lo, hi + 1).map((r) => r.id),
          );
        }
      } else {
        select('object', [id]);
        anchor.current = id;
      }
      setFocusId(id);
    },
    [select, selectMany, toggleSelect],
  );

  const onToggle = useCallback((id: Id) => {
    setExpanded((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const windowed = rows.length > WINDOW_THRESHOLD;
  const first = windowed ? Math.max(0, Math.floor(scrollTop / ITEM_ROW_HEIGHT) - OVERSCAN) : 0;
  const last = windowed
    ? Math.min(rows.length, Math.ceil((scrollTop + WINDOW_HEIGHT) / ITEM_ROW_HEIGHT) + OVERSCAN)
    : rows.length;
  const shown = rows.slice(first, last);

  // the one row that takes Tab: the last focused, else the first selected, else the first
  const tabStop =
    (focusId && rows.some((r) => r.id === focusId) ? focusId : null) ??
    rows.find((r) => selected.has(r.id))?.id ??
    rows[0]?.id ??
    null;

  const moveFocus = (id: Id) => {
    setFocusId(id);
    pendingFocus.current = id;
    const at = rows.findIndex((r) => r.id === id);
    const el = tree.current;
    if (windowed && el && at >= 0) {
      const top = at * ITEM_ROW_HEIGHT;
      if (top < el.scrollTop) el.scrollTop = top;
      else if (top + ITEM_ROW_HEIGHT > el.scrollTop + WINDOW_HEIGHT)
        el.scrollTop = top + ITEM_ROW_HEIGHT - WINDOW_HEIGHT;
      setScrollTop(el.scrollTop);
    }
  };
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const el = tree.current?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`);
    if (el) {
      pendingFocus.current = null;
      el.focus();
    }
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-item-id]')?.dataset.itemId;
    if (!id || (e.target as HTMLElement).closest('button')) return;
    const at = rows.findIndex((r) => r.id === id);
    const row = rows[at];
    if (!row) return;
    const go = (i: number) => {
      const target = rows[Math.min(rows.length - 1, Math.max(0, i))];
      if (target) moveFocus(target.id);
    };
    switch (e.key) {
      case 'ArrowDown':
        go(at + 1);
        break;
      case 'ArrowUp':
        go(at - 1);
        break;
      case 'Home':
        go(0);
        break;
      case 'End':
        go(rows.length - 1);
        break;
      case 'ArrowRight':
        if (row.isGroup && !row.expanded) onToggle(id);
        else go(at + 1);
        break;
      case 'ArrowLeft':
        if (row.isGroup && row.expanded) onToggle(id);
        else if (row.depth === 1) {
          const parent = [...rows.slice(0, at)].reverse().find((r) => r.depth === 0);
          if (parent) moveFocus(parent.id);
        }
        break;
      case 'Enter':
      case ' ':
        onPick(id, e);
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <aside className="items" aria-label="Items" data-testid="items-panel">
      <MessageBanner />
      {rows.length === 0 ? (
        <p className="hint">No objects yet. Add one from the toolbar.</p>
      ) : (
        <div
          ref={tree}
          role="tree"
          aria-label="Items"
          aria-multiselectable="true"
          className={`item-tree${windowed ? ' item-tree-windowed' : ''}`}
          style={windowed ? { height: WINDOW_HEIGHT } : undefined}
          data-testid="items-tree"
          onKeyDown={onKeyDown}
          onScroll={windowed ? (e) => setScrollTop(e.currentTarget.scrollTop) : undefined}
        >
          {windowed && <div style={{ height: first * ITEM_ROW_HEIGHT }} aria-hidden="true" />}
          {shown.map((r) => (
            <Row
              key={r.id}
              {...r}
              selected={selected.has(r.id)}
              tabStop={r.id === tabStop}
              onPick={onPick}
              onToggle={onToggle}
            />
          ))}
          {windowed && (
            <div style={{ height: (rows.length - last) * ITEM_ROW_HEIGHT }} aria-hidden="true" />
          )}
        </div>
      )}
    </aside>
  );
}
