import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import {
  pointAtWallDistance,
  snapWallPoint,
  touchesWalls,
  type WallSnapResult,
} from '@rp/geometry';
import { formatLength, parseLength, tryParseLength } from '@rp/units';
import type { Vec2 } from '@rp/schema';
import { drawWall, fitTypedChain } from '../../store/actions';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { axisDirection } from '../snapping';
import { usePlanView } from '../viewStore';
import type { PlanPointer, PlanTool } from './types';
import { loopStart, predictedInner, type ChainWall } from './wallLength';

interface WallToolState {
  start: Vec2 | null;
  /**
   * The walls drawn in the current chain, with the length typed for each. Tool state only: it
   * lets the chain be refitted when it closes a loop. Empty whenever `start` is not a chain.
   */
  chain: ChainWall[];
  cursor: Vec2;
  alt: boolean;
  snap: WallSnapResult | null;
  typed: string;
  error: string;
  /** The length box has keyboard focus because a length character was typed over a wall. */
  armed: boolean;
  set: (p: Partial<WallToolState>) => void;
}

export const useWallTool = create<WallToolState>()((set) => ({
  start: null,
  chain: [],
  cursor: { x: 0, y: 0 },
  alt: false,
  snap: null,
  typed: '',
  error: '',
  armed: false,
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

const isOnWall = (snap: WallSnapResult | null): boolean =>
  snap?.kind === 'wall' && snap.alongWall === true;

/** Recomputes the hover snap. Without a chain, leaving a wall also drops any half-typed length. */
function refreshSnap(): void {
  const { cursor, alt, start, set } = useWallTool.getState();
  const snap = computeSnap(cursor, alt);
  if (!start && !isOnWall(snap)) set({ snap, typed: '', error: '', armed: false });
  else set({ snap });
}

/**
 * Where a typed length ends, along the axis the pointer is nearest. A room-side length is drawn
 * as the length plus one thickness, which is right when both ends are room corners; once the
 * chain closes a loop the walls are refitted (see `place`). A centre-line length is drawn as is.
 */
function typedEnd(start: Vec2, cursor: Vec2, len: number): Vec2 {
  const dir = axisDirection(start, cursor);
  const { wallThickness, lengthMode } = useUiStore.getState();
  const full = lengthMode === 'centre' ? len : len + wallThickness;
  return { x: start.x + dir.x * full, y: start.y + dir.y * full };
}

/**
 * Draws one wall from the chain start to `end`; finishes the chain when it lands on existing
 * geometry. `typed` is the room-side length typed for the wall, if any. When the wall closes a
 * loop of the chain's own walls, the typed lengths are fitted in one more commit.
 */
function place(end: Vec2, typed: number | null = null): void {
  const { start, chain, set } = useWallTool.getState();
  if (!start) return;
  const thickness = useUiStore.getState().wallThickness;
  const existed = touchesWalls(useProjectStore.getState().derived.wallSnap, end);
  if (!drawWall(start, end, thickness)) return;
  const walls = [
    ...chain,
    {
      from: { x: Math.round(start.x), y: Math.round(start.y) },
      to: { x: Math.round(end.x), y: Math.round(end.y) },
      typed,
      thickness,
    },
  ];
  set({
    start: existed ? null : end,
    chain: existed ? [] : walls,
    typed: '',
    error: '',
    armed: false,
  });
  const k = existed ? loopStart(walls) : -1;
  if (k >= 0) fitTypedChain(walls.slice(k));
  refreshSnap();
}

/**
 * Enter in the length box. With a chain, the number is an inner-face length along the drawing
 * axis, even over a wall; Shift+Enter over a wall means the distance from the corner. Without a
 * chain, over a wall, it is the distance from the corner.
 */
export function commitTypedLength(fromCorner = false): void {
  // The snap may predate an undo or a delete.
  refreshSnap();
  const { start, cursor, typed, snap, set } = useWallTool.getState();
  if (typed.trim() === '') return;
  let len: number;
  try {
    len = parseLength(typed);
  } catch {
    set({ error: `Cannot read "${typed}" as a length` });
    return;
  }
  if (snap?.kind === 'wall' && snap.alongWall && (!start || fromCorner)) {
    const index = useProjectStore.getState().derived.wallSnap;
    const at = pointAtWallDistance(index, snap.targetId!, snap.referenceNodeId!, len);
    if (!at) {
      set({ error: 'That distance is outside the wall' });
      return;
    }
    if (start) place(at);
    else {
      set({ start: at, chain: [], typed: '', error: '', armed: false });
      refreshSnap();
    }
    return;
  }
  if (!start) return;
  // Only a room-side length is refitted when the chain closes; a centre-line one is exact as drawn.
  const roomSide = useUiStore.getState().lengthMode === 'inner';
  place(typedEnd(start, cursor, len), roomSide ? len : null);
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
  const lengthMode = useUiStore((s) => s.lengthMode);
  const chain = useWallTool((s) => s.chain);
  const armed = useWallTool((s) => s.armed);
  const cursor = useWallTool((s) => s.cursor);
  const input = useRef<HTMLInputElement>(null);
  const onWall = isOnWall(snap);
  // The box is shown over a wall, but only a chain or a typed length character arms it.
  const typing = start !== null || onWall;
  const active = start !== null || armed;
  useEffect(() => {
    if (active) input.current?.focus();
    else if (input.current && document.activeElement === input.current) input.current.blur();
  }, [active, start]);

  // Typing a length character over a wall arms the box before any shortcut sees the key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const tool = useWallTool.getState();
      if (tool.start || tool.armed || !isOnWall(tool.snap)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!/^[0-9.,]$/.test(e.key)) return;
      e.preventDefault();
      tool.set({ typed: e.key, error: '', armed: true });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // Undo, redo and deletes can replace the walls under a stale snap. The index is updated in
  // place, so its identity does not change; watch the change record instead.
  useEffect(
    () =>
      useProjectStore.subscribe((s, prev) => {
        if (s.change.version === prev.change.version) return;
        const d = s.change.dirty;
        const walls = d.all || d.nodes.size > 0 || d.walls.size > 0 || d.removedWalls.size > 0;
        if (walls && useWallTool.getState().snap) refreshSnap();
      }),
    [],
  );
  if (!snap) return null;

  const set = useWallTool.getState().set;
  // With a chain, a typed length moves the preview to where Enter would place the point.
  const typedLen = start ? tryParseLength(typed) : null;
  const typedAxis = start && typedLen !== null && typedLen > 0 ? typedLen : null;
  const end = start && typedAxis !== null ? typedEnd(start, cursor, typedAxis) : snap.point;
  const parts: string[] = [];
  if (start) {
    // The length the wall will have in the active mode, so the label matches what typing the same
    // number produces: a typed number is kept exactly, a pointer position is predicted.
    const centre = Math.round(Math.hypot(end.x - start.x, end.y - start.y));
    const shown =
      lengthMode === 'centre'
        ? centre
        : typedAxis !== null
          ? typedAxis
          : predictedInner(chain, start, end, thickness);
    parts.push(formatLength(Math.max(0, shown)));
  }
  if (typedAxis !== null) {
    if (onWall) parts.push(`Shift+Enter: ${formatLength(typedAxis)} from corner`);
  } else if (snap.kind === 'wall' && snap.distanceMm !== undefined)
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
                  commitTypedLength(e.shiftKey);
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  set({ start: null, chain: [], typed: '', error: '', armed: false });
                  e.currentTarget.blur();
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
      set({ start: null, chain: [], typed: '', error: '', armed: false });
      refreshSnap();
      return;
    }
    set({ cursor: p.mm, alt: p.alt });
    const snap = computeSnap(p.mm, p.alt);
    if (start) return place(snap.point);
    set({ start: snap.point, chain: [], typed: '', error: '', armed: false });
    refreshSnap();
  },
  move: (p) => {
    useWallTool.getState().set({ cursor: p.mm, alt: p.alt });
    refreshSnap();
  },
  up: () => undefined,
  keepsFocus: (e) => {
    const s = useWallTool.getState();
    return e.button === 0 && (s.start !== null || s.armed);
  },
  cancel: () => {
    const { start, typed, armed } = useWallTool.getState();
    useWallTool
      .getState()
      .set({ start: null, chain: [], snap: null, typed: '', error: '', armed: false });
    return start !== null || typed !== '' || armed;
  },
};
