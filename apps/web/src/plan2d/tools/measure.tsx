import { create } from 'zustand';
import { measure, snapToCorners } from '@rp/geometry';
import { formatLength } from '@rp/units';
import type { Vec2 } from '@rp/schema';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { snapToGrid } from '../snapping';
import { usePlanView } from '../viewStore';
import type { PlanTool } from './types';

interface MeasureState {
  a: Vec2 | null;
  b: Vec2 | null;
  hover: Vec2 | null;
}

export const useMeasure = create<MeasureState>()(() => ({ a: null, b: null, hover: null }));

/**
 * Inner-face corners first (that is where a tape measure goes), then the grid. With the grid Off
 * nothing snaps: the point is the raw position in whole millimetres.
 */
export function snapMeasure(raw: Vec2): Vec2 {
  if (useUiStore.getState().planGrid === 0) return snapToGrid(raw, 0);
  const corners = Object.values(useProjectStore.getState().derived.rooms).flatMap((r) => r.inner);
  const hit = snapToCorners(raw, corners, 100);
  return hit !== raw ? hit : snapToGrid(raw, useUiStore.getState().planGrid);
}

function Overlay() {
  const { a, b, hover } = useMeasure();
  const scale = usePlanView((v) => v.scale);
  const end = b ?? hover;
  if (!a) return null;
  return (
    <g pointerEvents="none">
      <circle cx={a.x} cy={a.y} r={4 / scale} className="snap-dot" />
      {end && <line x1={a.x} y1={a.y} x2={end.x} y2={end.y} className="measure-line" />}
      {b && <circle cx={b.x} cy={b.y} r={4 / scale} className="snap-dot" />}
    </g>
  );
}

export const measureTool: PlanTool = {
  Overlay,
  down: (p) => {
    const q = snapMeasure(p.mm);
    const { a, b } = useMeasure.getState();
    if (!a || b) useMeasure.setState({ a: q, b: null });
    else useMeasure.setState({ b: q });
  },
  move: (p) => useMeasure.setState({ hover: snapMeasure(p.mm) }),
  up: () => undefined,
  cancel: () => {
    const { a, b } = useMeasure.getState();
    useMeasure.setState({ a: null, b: null, hover: null });
    return a !== null || b !== null;
  },
};

export function MeasureReadout() {
  const { a, b } = useMeasure();
  if (!a || !b) return null;
  const m = measure(a, b);
  return (
    <div className="measure-readout" data-testid="measure-readout">
      <span data-testid="measure-dx">{formatLength(m.dx)}</span>
      <span> × </span>
      <span data-testid="measure-dy">{formatLength(m.dy)}</span>
      <span> · </span>
      <span data-testid="measure-distance">{formatLength(m.distance)}</span>
    </div>
  );
}
