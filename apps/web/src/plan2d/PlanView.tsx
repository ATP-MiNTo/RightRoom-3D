import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useProjectStore } from '../store/projectStore';
import {
  useCeilingIds,
  useLightIds,
  useObjectIds,
  useOpeningIds,
  useRoomIds,
  useWallIds,
} from '../store/selectors';
import { useUiStore, type Tool } from '../store/uiStore';
import {
  CeilingShape,
  DimensionLabels,
  GridLayer,
  GroupOutline,
  LampSymbol,
  ObjectRect,
  OpeningSymbol,
  RoomFill,
  WallShape,
} from './shapes';
import { OpeningGaps } from './OpeningGaps';
import { MeasureReadout, measureTool } from './tools/measure';
import { beamTool, ceilingTool, columnTool, openingTool } from './tools/placement';
import { selectTool } from './tools/select';
import type { PlanPointer, PlanTool } from './tools/types';
import { wallTool } from './tools/wall';
import { screenToMm, usePlanView } from './viewStore';

const TOOLS: Record<Tool, PlanTool> = {
  select: selectTool,
  wall: wallTool,
  opening: openingTool,
  column: columnTool,
  beam: beamTool,
  ceiling: ceilingTool,
  measure: measureTool,
};

/** Drops whatever the tools had in progress. True when any of them had something. */
export const cancelAllTools = (): boolean =>
  Object.values(TOOLS)
    .map((t) => t.cancel())
    .some(Boolean);

function targetOf(el: EventTarget | null): PlanPointer['target'] {
  const hit = (el as Element | null)?.closest?.('[data-kind]');
  const kind = hit?.getAttribute('data-kind');
  const id = hit?.getAttribute('data-id');
  return kind && id ? { kind, id } : null;
}

/** The 2D plan: an SVG whose user units are millimetres. */
export function PlanView() {
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const tool = useUiStore((s) => s.tool);
  const view = usePlanView();
  const wallIds = useWallIds();
  const openingIds = useOpeningIds();
  const ceilingIds = useCeilingIds();
  const roomIds = useRoomIds();
  const objectIds = useObjectIds();
  const lightIds = useLightIds();
  // ghost components exist only while some room compares another design
  const comparing = useUiStore((s) => Object.keys(s.compare).length > 0);
  const groupIds = useProjectStore((s) =>
    Object.keys(s.project.objects)
      .filter((id) => s.project.objects[id]!.childObjectIds)
      .join(','),
  );
  const active = TOOLS[tool];
  // Events read the tool from the store: a click right after a tool switch can arrive before React re-renders.
  const current = () => TOOLS[useUiStore.getState().tool];

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    // A 0 x 0 box means the plan is not laid out; keep the last real size.
    const measure = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        usePlanView.getState().setSize(el.clientWidth, el.clientHeight);
      }
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  // Switching tools abandons whatever the old one had in progress.
  useEffect(
    () => () => {
      cancelAllTools();
    },
    [tool],
  );

  // Fit the view to a project when it loads.
  useEffect(
    () =>
      useProjectStore.subscribe((s, prev) => {
        if (s.change.version === prev.change.version || s.change.kind !== 'load') return;
        const pts = Object.values(s.project.nodes).map((n) => n.pos);
        if (pts.length === 0) return;
        usePlanView.getState().fit({
          minX: Math.min(...pts.map((p) => p.x)),
          maxX: Math.max(...pts.map((p) => p.x)),
          minY: Math.min(...pts.map((p) => p.y)),
          maxY: Math.max(...pts.map((p) => p.y)),
        });
      }),
    [],
  );

  const toPointer = useCallback((e: ReactPointerEvent): PlanPointer => {
    const rect = svg.current!.getBoundingClientRect();
    const px = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    return {
      mm: screenToMm(usePlanView.getState(), px.x, px.y),
      px,
      target: targetOf(e.target),
      ctrl: e.ctrlKey || e.metaKey,
      shift: e.shiftKey,
      alt: e.altKey,
      button: e.button,
    };
  }, []);

  const onWheel = useCallback((e: React.WheelEvent) => {
    const rect = svg.current!.getBoundingClientRect();
    usePlanView
      .getState()
      .zoomAt(
        { x: e.clientX - rect.left, y: e.clientY - rect.top },
        e.deltaY < 0 ? 1.15 : 1 / 1.15,
      );
  }, []);

  const viewBox = `${view.originX} ${view.originY} ${view.width / view.scale} ${view.height / view.scale}`;

  return (
    <div className="plan" ref={wrap} data-testid="plan-wrap">
      <svg
        ref={svg}
        data-testid="plan"
        className={`plan-svg tool-${tool}`}
        viewBox={viewBox}
        style={{ ['--px' as string]: 1 / view.scale }}
        onMouseDown={(e) => {
          if (current().keepsFocus?.({ button: e.button })) e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (e.button === 1) e.preventDefault();
          current().down(toPointer(e));
        }}
        onPointerMove={(e) => current().move(toPointer(e))}
        onPointerUp={(e) => current().up(toPointer(e))}
        onDoubleClick={(e) => {
          const rect = svg.current!.getBoundingClientRect();
          const mm = screenToMm(
            usePlanView.getState(),
            e.clientX - rect.left,
            e.clientY - rect.top,
          );
          current().dblclick?.({
            mm,
            px: { x: 0, y: 0 },
            target: targetOf(e.target),
            ctrl: e.ctrlKey,
            shift: e.shiftKey,
            alt: e.altKey,
            button: 0,
          });
        }}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={onWheel}
      >
        <GridLayer />
        {roomIds.map((id) => (
          <RoomFill key={id} id={id} />
        ))}
        {ceilingIds.map((id) => (
          <CeilingShape key={id} id={id} />
        ))}
        {wallIds.map((id) => (
          <WallShape key={id} id={id} />
        ))}
        {openingIds.map((id) => (
          <OpeningSymbol key={id} id={id} />
        ))}
        {openingIds.map((id) => (
          <OpeningGaps key={id} id={id} />
        ))}
        {objectIds.map((id) => (
          <ObjectRect key={id} id={id} />
        ))}
        {lightIds.map((id) => (
          <LampSymbol key={id} id={id} />
        ))}
        {comparing && objectIds.map((id) => <ObjectRect key={id} id={id} ghost />)}
        {comparing && lightIds.map((id) => <LampSymbol key={id} id={id} ghost />)}
        {groupIds
          .split(',')
          .filter(Boolean)
          .map((id) => (
            <GroupOutline key={id} id={id} />
          ))}
        {roomIds.map((id) => (
          <DimensionLabels key={id} roomId={id} />
        ))}
        <active.Overlay />
      </svg>
      {tool === 'measure' && <MeasureReadout />}
    </div>
  );
}
