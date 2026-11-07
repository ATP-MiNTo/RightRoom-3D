import { create } from 'zustand';
import type { Vec2 } from '@rp/schema';
import { addOpening, addCeilingRect } from '../../store/actions';
import { addPreset } from '../../objects/actions';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { snapPlanPoint, snapToGrid } from '../snapping';
import type { PlanTool } from './types';

/* ---- Opening ---------------------------------------------------------------------------- */

export const openingTool: PlanTool = {
  Overlay: () => null,
  down: (p) => {
    if (p.target?.kind !== 'wall') return;
    const s = useProjectStore.getState();
    const wall = s.project.walls[p.target.id];
    if (!wall) return;
    const a = s.project.nodes[wall.startNodeId]!.pos;
    const b = s.project.nodes[wall.endNodeId]!.pos;
    const horizontal = a.y === b.y;
    const u = Math.abs(horizontal ? p.mm.x - a.x : p.mm.y - a.y);
    // which face the pointer is on decides the swing direction: left of start -> end is -n
    const across = horizontal
      ? (p.mm.y - a.y) * Math.sign(b.x - a.x)
      : -(p.mm.x - a.x) * Math.sign(b.y - a.y);
    const side = across < 0 ? 'left' : 'right';
    const id = addOpening(
      wall.id,
      snapToGrid({ x: u, y: 0 }, useUiStore.getState().planGrid).x,
      useUiStore.getState().openingKind,
      side,
    );
    if (id) useUiStore.getState().select('opening', [id]);
  },
  move: () => undefined,
  up: () => undefined,
  cancel: () => false,
};

/* ---- Column and beam -------------------------------------------------------------------- */

/** Column placement hugs an inner corner when the pointer is close to one. */
function columnPosition(raw: Vec2, half: number): Vec2 {
  const s = useProjectStore.getState();
  let best: { corner: Vec2; room: string } | null = null;
  let bestD = 400;
  for (const [roomId, r] of Object.entries(s.derived.rooms)) {
    for (const c of r.inner) {
      const d = Math.hypot(c.x - raw.x, c.y - raw.y);
      if (d < bestD) {
        bestD = d;
        best = { corner: c, room: roomId };
      }
    }
  }
  if (!best) return snapPlanPoint(s.project, raw, useUiStore.getState().planGrid).point;
  const poly = s.derived.rooms[best.room]!.inner;
  const cx = poly.reduce((a, p) => a + p.x, 0) / poly.length;
  const cy = poly.reduce((a, p) => a + p.y, 0) / poly.length;
  return {
    x: best.corner.x + Math.sign(cx - best.corner.x) * half,
    y: best.corner.y + Math.sign(cy - best.corner.y) * half,
  };
}

function placer(preset: 'column' | 'beam'): PlanTool {
  return {
    Overlay: () => null,
    down: (p) => {
      const at =
        preset === 'column'
          ? columnPosition(p.mm, 150)
          : snapPlanPoint(useProjectStore.getState().project, p.mm, useUiStore.getState().planGrid)
              .point;
      const id = addPreset(preset, at.x, at.y);
      if (id) useUiStore.getState().select('object', [id]);
    },
    move: () => undefined,
    up: () => undefined,
    cancel: () => false,
  };
}
export const columnTool = placer('column');
export const beamTool = placer('beam');

/* ---- Ceiling ---------------------------------------------------------------------------- */

const useCeilingDraft = create<{ a: Vec2 | null; b: Vec2 | null }>()(() => ({ a: null, b: null }));

function snapCorner(raw: Vec2): Vec2 {
  const s = useProjectStore.getState();
  for (const r of Object.values(s.derived.rooms)) {
    for (const c of r.inner) if (Math.hypot(c.x - raw.x, c.y - raw.y) <= 100) return { ...c };
  }
  return snapToGrid(raw, useUiStore.getState().planGrid);
}

function CeilingOverlay() {
  const { a, b } = useCeilingDraft();
  if (!a || !b) return null;
  return (
    <rect
      x={Math.min(a.x, b.x)}
      y={Math.min(a.y, b.y)}
      width={Math.abs(b.x - a.x)}
      height={Math.abs(b.y - a.y)}
      className="ceiling-draft"
      pointerEvents="none"
    />
  );
}

export const ceilingTool: PlanTool = {
  Overlay: CeilingOverlay,
  down: (p) => {
    const q = snapCorner(p.mm);
    useCeilingDraft.setState({ a: q, b: q });
  },
  move: (p) => {
    if (useCeilingDraft.getState().a) useCeilingDraft.setState({ b: snapCorner(p.mm) });
  },
  up: () => {
    const { a, b } = useCeilingDraft.getState();
    useCeilingDraft.setState({ a: null, b: null });
    if (a && b) addCeilingRect(a, b, useUiStore.getState().ceilingHeight);
  },
  cancel: () => {
    const was = useCeilingDraft.getState().a !== null;
    useCeilingDraft.setState({ a: null, b: null });
    return was;
  },
};
