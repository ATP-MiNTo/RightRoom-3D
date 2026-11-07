import { create } from 'zustand';
import { parseLength } from '@rp/units';
import type { Vec2 } from '@rp/schema';
import { drawWall } from '../../store/actions';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import {
  axisDirection,
  axisLock,
  nearestNode,
  nearestOnWall,
  snapPlanPoint,
  snapToGrid,
} from '../snapping';
import { formatLength } from '@rp/units';
import type { PlanPointer, PlanTool } from './types';
import { useEffect, useRef } from 'react';
import { usePlanView, mmToScreen } from '../viewStore';

interface WallToolState {
  start: Vec2 | null;
  cursor: Vec2;
  typed: string;
  error: string;
  set: (p: Partial<WallToolState>) => void;
}

export const useWallTool = create<WallToolState>()((set) => ({
  start: null,
  cursor: { x: 0, y: 0 },
  typed: '',
  error: '',
  set: (p) => set(p),
}));

/** End point for a click: axis-locked from the start, then snapped to nodes or walls that line up. */
function resolveEnd(raw: Vec2, start: Vec2): Vec2 {
  const project = useProjectStore.getState().project;
  const grid = useUiStore.getState().planGrid;
  const locked = axisLock(start, snapToGrid(raw, grid));
  const aligned = (q: Vec2) => q.x === start.x || q.y === start.y;
  const node = nearestNode(project, locked);
  if (node && aligned(node)) return { ...node };
  const wall = nearestOnWall(project, locked);
  // Land exactly on the wall's centre line, staying on the drawing axis.
  if (wall)
    return locked.x === start.x ? { x: start.x, y: wall.point.y } : { x: wall.point.x, y: start.y };
  return locked;
}

const touchesGeometry = (p: Vec2): boolean => {
  const project = useProjectStore.getState().project;
  return !!nearestNode(project, p, 0) || !!nearestOnWall(project, p, 0);
};

/** Draws one wall from the chain start to `end`; finishes the chain when it lands on existing geometry. */
function place(end: Vec2): void {
  const { start, set } = useWallTool.getState();
  if (!start) return;
  const thickness = useUiStore.getState().wallThickness;
  const existed = touchesGeometry(end);
  if (!drawWall(start, end, thickness)) return;
  set({ start: existed ? null : end, typed: '', error: '' });
}

export function commitTypedLength(): void {
  const { start, cursor, typed, set } = useWallTool.getState();
  if (!start || typed.trim() === '') return;
  let len: number;
  try {
    len = parseLength(typed);
  } catch {
    set({ error: `Cannot read "${typed}" as a length` });
    return;
  }
  const dir = axisDirection(start, cursor);
  const thickness = useUiStore.getState().wallThickness;
  // The typed value is the room-side face; a wall in a closed chain is that plus one thickness.
  place({ x: start.x + dir.x * (len + thickness), y: start.y + dir.y * (len + thickness) });
}

function Overlay() {
  const { start, cursor, typed, error, set } = useWallTool();
  const view = usePlanView();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (start) input.current?.focus();
  }, [start]);
  if (!start) return null;
  const end = resolveEnd(cursor, start);
  const len = Math.hypot(end.x - start.x, end.y - start.y);
  const at = mmToScreen(view, end);
  return (
    <>
      <g pointerEvents="none">
        <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} className="wall-preview" />
        <circle cx={start.x} cy={start.y} r={4 / view.scale} className="snap-dot" />
      </g>
      <foreignObject
        x={view.originX}
        y={view.originY}
        width={view.width / view.scale}
        height={view.height / view.scale}
        pointerEvents="none"
      >
        <div className="wall-input" style={{ left: at.x + 14, top: at.y + 14 }}>
          <span className="wall-preview-length">{formatLength(Math.round(len))}</span>
          <input
            ref={input}
            data-testid="wall-length-input"
            aria-label="Wall length"
            placeholder="type a length"
            value={typed}
            onChange={(e) => set({ typed: e.target.value, error: '' })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitTypedLength();
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                set({ start: null, typed: '' });
              }
            }}
          />
          {error && <span className="field-error">{error}</span>}
        </div>
      </foreignObject>
    </>
  );
}

export const wallTool: PlanTool = {
  Overlay,
  down: (p: PlanPointer) => {
    const { start, set } = useWallTool.getState();
    if (p.button === 2) return set({ start: null, typed: '' });
    const project = useProjectStore.getState().project;
    if (!start) {
      const snap = snapPlanPoint(project, p.mm, useUiStore.getState().planGrid);
      set({ start: snap.point, cursor: p.mm, typed: '' });
      return;
    }
    place(resolveEnd(p.mm, start));
  },
  move: (p) => useWallTool.getState().set({ cursor: p.mm }),
  up: () => undefined,
  cancel: () => {
    const { start, typed } = useWallTool.getState();
    useWallTool.getState().set({ start: null, typed: '', error: '' });
    return start !== null || typed !== '';
  },
};
