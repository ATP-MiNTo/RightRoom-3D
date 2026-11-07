import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import {
  pointAtWallDistance,
  snapWallPoint,
  touchesWalls,
  type WallSnapResult,
} from '@rp/geometry';
import { formatLength, parseLength } from '@rp/units';
import type { Vec2 } from '@rp/schema';
import { drawWall } from '../../store/actions';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { axisDirection } from '../snapping';
import { usePlanView } from '../viewStore';
import type { PlanPointer, PlanTool } from './types';

interface WallToolState {
  start: Vec2 | null;
  cursor: Vec2;
  alt: boolean;
  snap: WallSnapResult | null;
  typed: string;
  error: string;
  set: (p: Partial<WallToolState>) => void;
}

export const useWallTool = create<WallToolState>()((set) => ({
  start: null,
  cursor: { x: 0, y: 0 },
  alt: false,
  snap: null,
  typed: '',
  error: '',
  set: (p) => set(p),
}));

/** Capture radii in screen pixels; they are converted with the current zoom on every lookup. */
const RADIUS_PX = { node: 14, mid: 12, intersection: 10, guide: 6, wall: 12 };
/** Gap between a snap marker and its label or input, in screen pixels. */
const OFFSET_PX = 14;

function computeSnap(mm: Vec2, alt: boolean): WallSnapResult {
  const { scale } = usePlanView.getState();
  const ui = useUiStore.getState();
  const radiusMm = {
    node: RADIUS_PX.node / scale,
    mid: RADIUS_PX.mid / scale,
    intersection: RADIUS_PX.intersection / scale,
    guide: RADIUS_PX.guide / scale,
    wall: RADIUS_PX.wall / scale,
  };
  return snapWallPoint(mm, useProjectStore.getState().derived.wallSnap, {
    radiusMm,
    gridStep: ui.planGrid,
    start: useWallTool.getState().start,
    alt,
    guidesOn: ui.helpers.alignGuides,
  });
}

function refreshSnap(): void {
  const { cursor, alt, set } = useWallTool.getState();
  set({ snap: computeSnap(cursor, alt) });
}

/** Draws one wall from the chain start to `end`; finishes the chain when it lands on existing geometry. */
function place(end: Vec2): void {
  const { start, set } = useWallTool.getState();
  if (!start) return;
  const thickness = useUiStore.getState().wallThickness;
  const existed = touchesWalls(useProjectStore.getState().derived.wallSnap, end);
  if (!drawWall(start, end, thickness)) return;
  set({ start: existed ? null : end, typed: '', error: '' });
  refreshSnap();
}

export function commitTypedLength(): void {
  const { start, cursor, typed, snap, set } = useWallTool.getState();
  if (typed.trim() === '') return;
  let len: number;
  try {
    len = parseLength(typed);
  } catch {
    set({ error: `Cannot read "${typed}" as a length` });
    return;
  }
  if (snap?.kind === 'wall' && snap.alongWall) {
    const index = useProjectStore.getState().derived.wallSnap;
    const at = pointAtWallDistance(index, snap.targetId!, snap.referenceNodeId!, len);
    if (!at) {
      set({ error: 'That distance is outside the wall' });
      return;
    }
    if (start) place(at);
    else {
      set({ start: at, typed: '', error: '' });
      refreshSnap();
    }
    return;
  }
  if (!start) return;
  const dir = axisDirection(start, cursor);
  const thickness = useUiStore.getState().wallThickness;
  // The typed value is the room-side face; a wall in a closed chain is that plus one thickness.
  place({ x: start.x + dir.x * (len + thickness), y: start.y + dir.y * (len + thickness) });
}

const MARKER_PX = 7;

function Marker({ snap, scale }: { snap: WallSnapResult; scale: number }) {
  if (snap.kind === 'grid' || snap.kind === 'none') return null;
  const { x, y } = snap.point;
  const r = MARKER_PX / scale;
  const common = { 'data-testid': 'wall-snap-marker', 'data-kind': snap.kind } as const;
  if (snap.kind === 'midpoint') {
    const pts = `${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}`;
    return <polygon {...common} points={pts} className="snap-marker snap-marker-mid" />;
  }
  if (snap.kind === 'guideIntersection') {
    const d = `M${x - r},${y - r}L${x + r},${y + r}M${x - r},${y + r}L${x + r},${y - r}`;
    return <path {...common} d={d} className="snap-marker snap-marker-cross" />;
  }
  const radius = snap.kind === 'node' ? r : r * 0.6;
  return (
    <circle
      {...common}
      cx={x}
      cy={y}
      r={radius}
      className={`snap-marker snap-marker-${snap.kind}`}
    />
  );
}

function Overlay() {
  const start = useWallTool((s) => s.start);
  const snap = useWallTool((s) => s.snap);
  const typed = useWallTool((s) => s.typed);
  const error = useWallTool((s) => s.error);
  const scale = usePlanView((s) => s.scale);
  const thickness = useUiStore((s) => s.wallThickness);
  const input = useRef<HTMLInputElement>(null);
  const onWall = snap?.kind === 'wall' && snap.alongWall === true;
  const typing = start !== null || onWall;
  useEffect(() => {
    if (typing) input.current?.focus();
  }, [typing]);
  if (!snap) return null;

  const set = useWallTool.getState().set;
  const end = snap.point;
  const parts: string[] = [];
  if (start) {
    // Inner-face length, so the label matches what typing the same number produces.
    const len = Math.hypot(end.x - start.x, end.y - start.y);
    parts.push(formatLength(Math.max(0, Math.round(len) - thickness)));
  }
  if (snap.kind === 'wall' && snap.distanceMm !== undefined)
    parts.push(`${formatLength(snap.distanceMm)} from corner`);
  const gap = OFFSET_PX / scale;

  return (
    <>
      <g pointerEvents="none">
        {snap.guides.map((g, i) =>
          g.axis === 'x' ? (
            <line key={i} x1={g.value} y1={g.from} x2={g.value} y2={g.to} className="guide" />
          ) : (
            <line key={i} x1={g.from} y1={g.value} x2={g.to} y2={g.value} className="guide" />
          ),
        )}
        {start && (
          <>
            <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} className="wall-preview" />
            <circle cx={start.x} cy={start.y} r={4 / scale} className="snap-dot" />
          </>
        )}
        <Marker snap={snap} scale={scale} />
        {parts.length > 0 && (
          <text
            data-testid="wall-snap-label"
            x={end.x + gap}
            y={end.y - gap / 2}
            className="dim-label"
          >
            {parts.join(' · ')}
          </text>
        )}
      </g>
      {typing && (
        <foreignObject
          x={end.x + gap}
          y={end.y + gap / 2}
          width={240 / scale}
          height={60 / scale}
          pointerEvents="none"
        >
          <div className="wall-input">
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
                  refreshSnap();
                }
              }}
            />
            {error && <span className="field-error">{error}</span>}
          </div>
        </foreignObject>
      )}
    </>
  );
}

export const wallTool: PlanTool = {
  Overlay,
  down: (p: PlanPointer) => {
    const { start, set } = useWallTool.getState();
    if (p.button === 2) {
      set({ start: null, typed: '', error: '' });
      refreshSnap();
      return;
    }
    set({ cursor: p.mm, alt: p.alt });
    const snap = computeSnap(p.mm, p.alt);
    if (start) return place(snap.point);
    set({ start: snap.point, typed: '', error: '' });
    refreshSnap();
  },
  move: (p) => {
    useWallTool.getState().set({ cursor: p.mm, alt: p.alt });
    refreshSnap();
  },
  up: () => undefined,
  cancel: () => useWallTool.getState().set({ start: null, snap: null, typed: '', error: '' }),
};
