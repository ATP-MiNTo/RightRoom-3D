import type { Id, Vec2 } from '@rp/schema';
import { clickTarget } from '../../objects/selection';
import { useDragStore } from '../../store/dragStore';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { usePlanView } from '../viewStore';
import { beginDrag, type DragController } from '../objectDrag';
import { beginLampDrag, beginStripEndDrag, type LampDrag, type StripEndDrag } from '../lampDrag';
import { beginOpeningDrag, type OpeningDrag } from '../openingDrag';
import type { PlanPointer, PlanTool } from './types';
import { partAtPoint } from '../hitTest';

type Gesture =
  | { kind: 'pan'; lastPx: Vec2 }
  | { kind: 'room'; id: Id; startPx: Vec2 }
  | { kind: 'object'; id: Id; startPx: Vec2; startMm: Vec2; controller: DragController | null }
  | { kind: 'light'; id: Id; startPx: Vec2; startMm: Vec2; controller: LampDrag | null }
  | { kind: 'stripEnd'; drag: StripEndDrag }
  | { kind: 'opening'; startPx: Vec2; startMm: Vec2; id: Id; drag: OpeningDrag | null }
  | null;

let gesture: Gesture = null;
const DRAG_THRESHOLD_PX = 4;

function selectTarget(p: PlanPointer): void {
  const ui = useUiStore.getState();
  const t = p.target;
  if (!t) {
    if (!p.ctrl) ui.clearSelection();
    return;
  }
  if (t.kind === 'wall' || t.kind === 'opening' || t.kind === 'ceiling') {
    if (p.ctrl) ui.toggleSelect(t.kind, t.id);
    else ui.select(t.kind, [t.id]);
  }
}

function Overlay() {
  const guides = useDragStore((s) => s.guides);
  return (
    <g pointerEvents="none">
      {guides.map((g, i) =>
        g.axis === 'x' ? (
          <line key={i} x1={g.value} y1={g.from} x2={g.value} y2={g.to} className="guide" />
        ) : (
          <line key={i} x1={g.from} y1={g.value} x2={g.to} y2={g.value} className="guide" />
        ),
      )}
    </g>
  );
}

export const selectTool: PlanTool = {
  Overlay,
  down: (p) => {
    const ui = useUiStore.getState();
    const t = p.target;
    if (t?.kind === 'object') {
      const store = useProjectStore.getState();
      const objects = store.project.objects;
      const sel = ui.selection;
      const picked = clickTarget(objects, t.id, false);
      const already = sel.kind === 'object' && sel.ids.includes(picked);
      if (p.ctrl) ui.toggleSelect('object', picked);
      else if (!already) ui.select('object', [picked]);
      const after = useUiStore.getState().selection;
      gesture = after.ids.includes(picked)
        ? { kind: 'object', id: t.id, startPx: p.px, startMm: p.mm, controller: null }
        : null;
      return;
    }
    if (t?.kind === 'stripEndA' || t?.kind === 'stripEndB') {
      const s = useProjectStore.getState();
      const drag = beginStripEndDrag(s.project, s.derived, t.id, t.kind === 'stripEndA' ? 1 : -1);
      gesture = drag ? { kind: 'stripEnd', drag } : null;
      return;
    }
    if (t?.kind === 'light') {
      const sel = ui.selection;
      const already = sel.kind === 'light' && sel.ids.includes(t.id);
      if (p.ctrl) ui.toggleSelect('light', t.id);
      else if (!already) ui.select('light', [t.id]);
      const after = useUiStore.getState().selection;
      gesture = after.ids.includes(t.id)
        ? { kind: 'light', id: t.id, startPx: p.px, startMm: p.mm, controller: null }
        : null;
      return;
    }
    if (t?.kind === 'room') {
      // A click selects the room on release; a drag past the threshold pans instead.
      gesture = p.ctrl ? null : { kind: 'room', id: t.id, startPx: p.px };
      return;
    }
    selectTarget(p);
    if (!t) gesture = { kind: 'pan', lastPx: p.px };
    else if (t.kind === 'opening' && !p.ctrl)
      gesture = { kind: 'opening', id: t.id, startPx: p.px, startMm: p.mm, drag: null };
    else gesture = null;
  },
  move: (p) => {
    if (!gesture) return;
    if (gesture.kind === 'pan') {
      usePlanView.getState().panBy(p.px.x - gesture.lastPx.x, p.px.y - gesture.lastPx.y);
      gesture.lastPx = p.px;
      return;
    }
    if (gesture.kind === 'room') {
      const r = gesture;
      if (Math.hypot(p.px.x - r.startPx.x, p.px.y - r.startPx.y) < DRAG_THRESHOLD_PX) return;
      useUiStore.getState().clearSelection();
      usePlanView.getState().panBy(p.px.x - r.startPx.x, p.px.y - r.startPx.y);
      gesture = { kind: 'pan', lastPx: p.px };
      return;
    }
    if (gesture.kind === 'stripEnd') {
      gesture.drag.move(p.mm, p.alt);
      return;
    }
    if (gesture.kind === 'opening') {
      const o = gesture;
      if (!o.drag) {
        if (Math.hypot(p.px.x - o.startPx.x, p.px.y - o.startPx.y) < DRAG_THRESHOLD_PX) return;
        o.drag = beginOpeningDrag(o.id, o.startMm);
        if (!o.drag) return;
      }
      o.drag.move(p.mm);
      return;
    }
    if (gesture.kind === 'light') {
      const g = gesture;
      if (!g.controller) {
        if (Math.hypot(p.px.x - g.startPx.x, p.px.y - g.startPx.y) < DRAG_THRESHOLD_PX) return;
        const s = useProjectStore.getState();
        g.controller = beginLampDrag(
          s.project,
          s.derived,
          useUiStore.getState().helpers,
          useUiStore.getState().selection.ids,
          g.id,
          g.startMm,
        );
        if (!g.controller) return;
      }
      g.controller.move(p.mm, p.alt);
      return;
    }
    const g = gesture;
    if (!g.controller) {
      if (Math.hypot(p.px.x - g.startPx.x, p.px.y - g.startPx.y) < DRAG_THRESHOLD_PX) return;
      const s = useProjectStore.getState();
      g.controller = beginDrag(
        s.project,
        s.derived,
        useUiStore.getState().helpers,
        useUiStore.getState().selection.ids,
        g.id,
        g.startMm,
      );
      if (!g.controller) return;
    }
    g.controller.move(p.mm, p.alt);
  },
  up: () => {
    const g = gesture;
    gesture = null;
    if (g?.kind === 'room') useUiStore.getState().select('room', [g.id]);
    if (g?.kind === 'object' && g.controller) g.controller.end();
    if (g?.kind === 'light' && g.controller) g.controller.end();
    if (g?.kind === 'stripEnd') g.drag.end();
    if (g?.kind === 'opening') g.drag?.end();
  },
  dblclick: (p) => {
    if (p.target?.kind !== 'object') return;
    const s = useProjectStore.getState();
    const obj = s.project.objects[p.target.id];
    if (!obj) return;
    const part = partAtPoint(s.project, obj.id, p.mm);
    useUiStore.getState().select('object', [obj.id], part);
  },
  cancel: () => {
    const was = gesture !== null;
    if (gesture?.kind === 'object') gesture.controller?.cancel();
    if (gesture?.kind === 'light') gesture.controller?.cancel();
    if (gesture?.kind === 'stripEnd') gesture.drag.cancel();
    if (gesture?.kind === 'opening') gesture.drag?.cancel();
    gesture = null;
    return was;
  },
};
