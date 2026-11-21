import { memo, useMemo, type ReactElement } from 'react';
import { doubleDoorLeaves, partFootprint, slidingPanels, type PartFootprint } from '@rp/geometry';
import { formatLength } from '@rp/units';
import { openingHinge, openingSwing, type Id, type Part } from '@rp/schema';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import {
  useCeiling,
  useFootprint,
  useLight,
  useObject,
  useOpening,
  useRoomDerived,
  useWall,
} from '../store/selectors';
import { useUiStore, type Selection } from '../store/uiStore';
import { useLightView, useObjectView } from '../store/variants';
import { planClearance } from '../objects/clearance';
import { objectSize } from '../objects/partBox';
import { lightHalf } from '../lights/kinds';
import { usePlanView } from './viewStore';

const useSelected = (kind: Selection['kind'], id: Id) =>
  useUiStore((s) => s.selection.kind === kind && s.selection.ids.includes(id));

const pts = (poly: readonly { x: number; y: number }[]) =>
  poly.map((p) => `${p.x},${p.y}`).join(' ');

export function GridLayer() {
  const view = usePlanView();
  const step = view.scale >= 0.3 ? 100 : view.scale >= 0.08 ? 500 : 1000;
  const x0 = Math.floor(view.originX / step) * step;
  const y0 = Math.floor(view.originY / step) * step;
  const x1 = view.originX + view.width / view.scale;
  const y1 = view.originY + view.height / view.scale;
  const lines: ReactElement[] = [];
  for (let x = x0; x <= x1; x += step)
    lines.push(
      <line
        key={`x${x}`}
        x1={x}
        y1={y0}
        x2={x}
        y2={y1}
        className={x % 1000 === 0 ? 'grid-major' : 'grid-minor'}
      />,
    );
  for (let y = y0; y <= y1; y += step)
    lines.push(
      <line
        key={`y${y}`}
        x1={x0}
        y1={y}
        x2={x1}
        y2={y}
        className={y % 1000 === 0 ? 'grid-major' : 'grid-minor'}
      />,
    );
  return (
    <g className="grid" pointerEvents="none">
      {lines}
    </g>
  );
}

export const RoomFill = memo(function RoomFill({ id }: { id: Id }) {
  const d = useRoomDerived(id);
  const selected = useSelected('room', id);
  const dimmed = useUiStore((s) => s.ceilingScope !== null && s.ceilingScope !== id);
  if (!d) return null;
  return (
    <polygon
      points={pts(d.inner)}
      className={selected ? 'room-fill room-selected' : dimmed ? 'room-fill room-dim' : 'room-fill'}
      data-kind="room"
      data-id={id}
    />
  );
});

export const WallShape = memo(function WallShape({ id }: { id: Id }) {
  const wall = useWall(id);
  const foot = useFootprint(id);
  const selected = useSelected('wall', id);
  if (!wall || !foot) return null;
  return (
    <polygon
      points={pts(foot)}
      className={selected ? 'wall wall-selected' : 'wall'}
      data-kind="wall"
      data-id={id}
      data-testid={`wall-${id}`}
    />
  );
});

/** A swung-open leaf in the wall's frame: a line from the hinge and the arc its tip sweeps. */
function SwingLeaf({
  hingeU,
  farU,
  side,
  leafClass,
  arcClass,
  leaf,
}: {
  hingeU: number;
  farU: number;
  side: 1 | -1;
  leafClass: string;
  arcClass: string;
  leaf: string;
}) {
  const length = Math.abs(farU - hingeU);
  const tipY = side * length;
  const cross = -tipY * (farU - hingeU);
  return (
    <>
      <line x1={hingeU} y1={0} x2={hingeU} y2={tipY} className={leafClass} data-leaf={leaf} />
      <path
        d={`M ${hingeU} ${tipY} A ${length} ${length} 0 0 ${cross > 0 ? 1 : 0} ${farU} 0`}
        className={arcClass}
        data-leaf={leaf}
      />
    </>
  );
}

/** A short arrow along the wall centre line, drawn on a panel that slides. */
function SlideArrow({ u0, u1, dir }: { u0: number; u1: number; dir: -1 | 1 }) {
  const mid = (u0 + u1) / 2;
  const half = Math.min((u1 - u0) * 0.2, 200);
  const head = Math.min(half, 70);
  const tip = mid + dir * half;
  return (
    <path
      d={`M ${mid - dir * half} 0 L ${tip} 0 M ${tip - dir * head} ${-head * 0.6} L ${tip} 0 L ${tip - dir * head} ${head * 0.6}`}
      className="slide-arrow"
      data-dir={dir}
    />
  );
}

export const OpeningSymbol = memo(function OpeningSymbol({ id }: { id: Id }) {
  const o = useOpening(id);
  const wall = useWall(o?.wallId ?? '');
  const a = useProjectStore((s) => (wall ? s.project.nodes[wall.startNodeId]?.pos : undefined));
  const b = useProjectStore((s) => (wall ? s.project.nodes[wall.endNodeId]?.pos : undefined));
  const selected = useSelected('opening', id);
  const previewOffset = useDragStore((s) => s.openingOffsets[id]);
  if (!o || !wall || !a || !b) return null;
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const h = wall.thickness / 2;
  const side = openingSwing(o) === 'in' ? -1 : 1;
  const u0 = previewOffset ?? o.offset;
  const u1 = u0 + o.width;
  const hinged = openingHinge(o) === 'right' ? [u1, u0] : [u0, u1];
  const windowLines = (
    <>
      <line x1={u0} y1={-h / 2} x2={u1} y2={-h / 2} className="window-line" />
      <line x1={u0} y1={0} x2={u1} y2={0} className="window-line" />
      <line x1={u0} y1={h / 2} x2={u1} y2={h / 2} className="window-line" />
    </>
  );
  let body: ReactElement;
  switch (o.kind) {
    case 'swingDoor':
      body = (
        <SwingLeaf
          hingeU={hinged[0]!}
          farU={hinged[1]!}
          side={side}
          leafClass="door-leaf"
          arcClass="door-arc"
          leaf="single"
        />
      );
      break;
    case 'doubleDoor':
      body = (
        <>
          {doubleDoorLeaves(o).map((l) => (
            <SwingLeaf
              key={l.hinge}
              hingeU={u0 + (l.hinge === 'start' ? l.u0 : l.u1)}
              farU={u0 + (l.hinge === 'start' ? l.u1 : l.u0)}
              side={side}
              leafClass="door-leaf"
              arcClass="door-arc"
              leaf={l.hinge}
            />
          ))}
        </>
      );
      break;
    case 'casementWindow':
      body = (
        <>
          {windowLines}
          <SwingLeaf
            hingeU={hinged[0]!}
            farU={hinged[1]!}
            side={side}
            leafClass="window-leaf"
            arcClass="window-arc"
            leaf="single"
          />
        </>
      );
      break;
    case 'slidingDoor':
    case 'slidingWindow': {
      const kindClass = o.kind === 'slidingDoor' ? 'door-panel' : 'window-panel';
      body = (
        <>
          {slidingPanels(o).map((p, i) => {
            const y = (p.lane === 0 ? -1 : 1) * (h / 2);
            return (
              <g key={i} data-panel={i}>
                <line
                  x1={u0 + p.u0}
                  y1={y}
                  x2={u0 + p.u1}
                  y2={y}
                  className={`panel-line ${kindClass}${p.fixed ? ' panel-fixed' : ''}`}
                />
                {p.slides !== 0 && <SlideArrow u0={u0 + p.u0} u1={u0 + p.u1} dir={p.slides} />}
              </g>
            );
          })}
        </>
      );
      break;
    }
    default:
      body = windowLines;
  }
  return (
    <g
      transform={`translate(${a.x} ${a.y}) rotate(${angle})`}
      className={selected ? 'opening opening-selected' : 'opening'}
      data-kind="opening"
      data-opening-kind={o.kind}
      data-id={id}
      data-testid={`opening-${id}`}
    >
      <rect x={u0} y={-h} width={o.width} height={wall.thickness} className="opening-gap" />
      {body}
    </g>
  );
});

export const CeilingShape = memo(function CeilingShape({ id }: { id: Id }) {
  const c = useCeiling(id);
  const selected = useSelected('ceiling', id);
  if (!c) return null;
  const xs = c.polygon.map((p) => p.x);
  const ys = c.polygon.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const height = c.shape.kind === 'flat' ? c.shape.height : 0;
  return (
    <g data-kind="ceiling" data-id={id}>
      <polygon
        points={pts(c.polygon)}
        className={selected ? 'ceiling ceiling-selected' : 'ceiling'}
        pointerEvents="none"
      />
      <text
        x={cx}
        y={cy}
        className="ceiling-label"
        textAnchor="middle"
        data-kind="ceiling"
        data-id={id}
        data-testid={`ceiling-label-${id}`}
      >
        {formatLength(height)}
      </text>
    </g>
  );
});

/**
 * The centre-line length of one wall, drawn at the middle of the wall. A wall between two rooms is
 * drawn by the room with the lower id only, so it is not labelled twice.
 */
const CentreDimension = memo(function CentreDimension({
  roomId,
  wallId,
}: {
  roomId: Id;
  wallId: Id;
}) {
  const drawn = useProjectStore((s) => {
    const faces = s.derived.faceRooms.get(wallId);
    return [faces?.left, faces?.right].filter((r): r is Id => !!r).sort()[0] === roomId;
  });
  const ends = useProjectStore((s) => {
    const w = s.project.walls[wallId];
    const a = w && s.project.nodes[w.startNodeId]?.pos;
    const b = w && s.project.nodes[w.endNodeId]?.pos;
    return a && b ? `${a.x},${a.y},${b.x},${b.y}` : '';
  });
  if (!drawn || !ends) return null;
  const [ax, ay, bx, by] = ends.split(',').map(Number) as [number, number, number, number];
  return (
    <text
      x={(ax + bx) / 2}
      y={(ay + by) / 2}
      className="dim-label"
      textAnchor="middle"
      dominantBaseline="middle"
      data-testid={`dim-${roomId}-${wallId}`}
    >
      {formatLength(Math.round(Math.hypot(bx - ax, by - ay)))}
    </text>
  );
});

/**
 * Dimension labels for one room, one per boundary wall: the room-side length inside the room, or
 * in centre-line mode the centre-line length at the wall.
 */
export const DimensionLabels = memo(function DimensionLabels({ roomId }: { roomId: Id }) {
  const d = useRoomDerived(roomId);
  const lengthMode = useUiStore((s) => s.lengthMode);
  if (!d) return null;
  if (lengthMode === 'centre') {
    return (
      <g pointerEvents="none">
        {d.edges.map((e) => (
          <CentreDimension key={e.wallId} roomId={roomId} wallId={e.wallId} />
        ))}
      </g>
    );
  }
  const cx = d.inner.reduce((s, p) => s + p.x, 0) / d.inner.length;
  const cy = d.inner.reduce((s, p) => s + p.y, 0) / d.inner.length;
  return (
    <g pointerEvents="none">
      {d.edges.map((e) => {
        const len = Math.round(Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y));
        if (len === 0) return null;
        const mx = (e.from.x + e.to.x) / 2;
        const my = (e.from.y + e.to.y) / 2;
        // nudge towards the room's middle so the label sits inside the room
        const nx = e.from.y === e.to.y ? 0 : Math.sign(cx - mx);
        const ny = e.from.x === e.to.x ? 0 : Math.sign(cy - my);
        return (
          <text
            key={e.wallId + e.from.x + e.from.y}
            x={mx + nx * 220}
            y={my + ny * 220}
            className="dim-label"
            textAnchor="middle"
            dominantBaseline="middle"
            data-testid={`dim-${roomId}-${e.wallId}`}
          >
            {formatLength(len)}
          </text>
        );
      })}
    </g>
  );
});

/**
 * An object's footprints. With `ghost` it draws only while the object is a compare ghost (a
 * design of its room other than the active one, picked in compare mode): faint and never hit.
 * Without it, only while the object is in its room's active design (or in no room).
 */
export const ObjectRect = memo(function ObjectRect({
  id,
  ghost = false,
}: {
  id: Id;
  ghost?: boolean;
}) {
  const obj = useObject(id);
  const size = useProjectStore((s) => {
    const o = s.project.objects[id];
    if (!o) return '0x0';
    if (o.childObjectIds) return 'group';
    const sz = objectSize(o.partIds.map((p) => s.project.parts[p]).filter((p): p is Part => !!p));
    return `${sz.w}x${sz.d}`;
  });
  // a string, so the object re-renders only when a footprint changes
  const footprintJson = useProjectStore((s) => {
    const o = s.project.objects[id];
    if (!o || o.childObjectIds) return '[]';
    return JSON.stringify(
      o.partIds.flatMap((p) => {
        const part = s.project.parts[p];
        return part ? [partFootprint(part)] : [];
      }),
    );
  });
  const footprints = useMemo(() => JSON.parse(footprintJson) as PartFootprint[], [footprintJson]);
  const preview = useDragStore((s) => s.objectPositions[id]);
  const flags = useDragStore((s) => s.flags[id]);
  const selected = useSelected('object', id);
  const inSelectedGroup = useUiStore((s) => {
    const g = obj?.groupId;
    return !!g && s.selection.kind === 'object' && s.selection.ids.includes(g);
  });
  const clearanceOn = useUiStore((s) => s.helpers.clearance);
  const view = useObjectView(id);
  const ghostOpacity = useUiStore((s) => (view === 'ghost' ? s.compareOpacity / 100 : 1));
  if (!obj || obj.hidden || obj.childObjectIds) return null;
  if (view !== (ghost ? 'ghost' : 'shown')) return null;
  const [w = 0, d = 0] = size.split('x').map(Number);
  if (ghost) {
    // another design of the room, compared over the active one: drawn faintly, never hit
    return (
      <g
        transform={`translate(${obj.position.x} ${obj.position.z}) rotate(${-obj.rotation.y})`}
        className="object-ghost"
        opacity={ghostOpacity}
        pointerEvents="none"
        data-ghost="object"
        data-testid={`ghost-object-${id}`}
      >
        <g transform={obj.mirrorX ? 'scale(-1 1)' : undefined}>
          {footprints.map((f, i) =>
            f.kind === 'circle' ? (
              <circle key={i} cx={f.cx} cy={f.cy} r={f.r} className="object ghost" />
            ) : (
              <polygon
                key={i}
                points={f.points.map((q) => `${q.x},${q.y}`).join(' ')}
                className="object ghost"
              />
            ),
          )}
        </g>
        <line x1={-w / 2} y1={d / 2} x2={w / 2} y2={d / 2} className="object-front" />
      </g>
    );
  }
  const pos = preview ?? obj.position;
  const cls = [
    'object',
    selected || inSelectedGroup ? 'object-selected' : '',
    flags?.collides ? 'object-collides' : '',
    obj.locked ? 'object-locked' : '',
  ].join(' ');
  const c = obj.clearance && planClearance(obj.clearance, obj.mirrorX);
  return (
    <g
      transform={`translate(${pos.x} ${pos.z}) rotate(${-obj.rotation.y})`}
      data-kind="object"
      data-id={id}
      data-testid={`object-${id}`}
    >
      {clearanceOn && c && (c.front > 0 || c.back > 0 || c.left > 0 || c.right > 0) && (
        <rect
          x={-w / 2 - c.left}
          y={-d / 2 - c.back}
          width={w + c.left + c.right}
          height={d + c.front + c.back}
          className={flags?.clearance ? 'clearance clearance-hit' : 'clearance'}
          pointerEvents="none"
        />
      )}
      <g transform={obj.mirrorX ? 'scale(-1 1)' : undefined}>
        {footprints.map((f, i) =>
          f.kind === 'circle' ? (
            <circle key={i} cx={f.cx} cy={f.cy} r={f.r} className={cls} data-footprint="circle" />
          ) : (
            <polygon
              key={i}
              points={f.points.map((q) => `${q.x},${q.y}`).join(' ')}
              className={cls}
              data-footprint="polygon"
            />
          ),
        )}
      </g>
      <line
        x1={-w / 2}
        y1={d / 2}
        x2={w / 2}
        y2={d / 2}
        className="object-front"
        pointerEvents="none"
      />
    </g>
  );
});

export function GroupOutline({ id }: { id: Id }) {
  const group = useObject(id);
  const box = useProjectStore((s) => {
    const g = s.project.objects[id];
    if (!g?.childObjectIds) return null;
    const rects = g.childObjectIds.flatMap((c) => {
      const o = s.project.objects[c];
      if (!o) return [];
      const sz = objectSize(o.partIds.map((p) => s.project.parts[p]).filter((p): p is Part => !!p));
      const r = Math.max(sz.w, sz.d) / 2;
      return [
        { x0: o.position.x - r, x1: o.position.x + r, y0: o.position.z - r, y1: o.position.z + r },
      ];
    });
    if (rects.length === 0) return null;
    return `${Math.min(...rects.map((r) => r.x0))},${Math.min(...rects.map((r) => r.y0))},${Math.max(...rects.map((r) => r.x1))},${Math.max(...rects.map((r) => r.y1))}`;
  });
  const selected = useSelected('object', id);
  if (!group || !box || !selected) return null;
  const [x0, y0, x1, y1] = box.split(',').map(Number) as [number, number, number, number];
  return (
    <rect
      x={x0}
      y={y0}
      width={x1 - x0}
      height={y1 - y0}
      className="group-outline"
      pointerEvents="none"
    />
  );
}

/** Radius of a selected strip's end handles on the plan, mm. */
const STRIP_HANDLE = 70;

/**
 * A lamp's plan symbol, drawn in the lamp's own frame (yaw turns it like an object). The faint
 * outer circle is the click target. A lamp being dragged reads its preview pose instead. With
 * `ghost`, like `ObjectRect`, it draws only as a compare ghost: faint, no hit circle, no handles.
 */
export const LampSymbol = memo(function LampSymbol({
  id,
  ghost = false,
}: {
  id: Id;
  ghost?: boolean;
}) {
  const light = useLight(id);
  const pose = useDragStore((s) => s.lightPoses[id]);
  const liveLength = useDragStore((s) => s.lightLive[id]?.length);
  const selected = useSelected('light', id);
  const view = useLightView(id);
  const ghostOpacity = useUiStore((s) => (view === 'ghost' ? s.compareOpacity / 100 : 1));
  if (!light || view !== (ghost ? 'ghost' : 'shown')) return null;
  // a compare ghost keeps its stored pose and is never selected, dragged or hit
  const pos = (!ghost && pose?.position) || light.position;
  const yaw = !ghost && pose ? (pose.yaw ?? 0) : (light.yaw ?? 0);
  const cls = [
    'lamp',
    light.on ? 'lamp-on' : 'lamp-off',
    selected && !ghost ? 'lamp-selected' : '',
  ].join(' ');
  const [hx, hz] = lightHalf(light.kind, liveLength ?? light.length);
  const reach = Math.max(hx, hz) + 60;
  const tilt = light.kind === 'spot' ? (light.tilt ?? 0) : 0;
  // the spot's aim: an arrow along its front (+z, down the symbol at yaw 0), longer as it tilts
  const aim = hx + 90 + tilt * 5;
  return (
    <g
      transform={`translate(${pos.x} ${pos.z}) rotate(${-yaw})`}
      {...(ghost
        ? {
            className: 'lamp-ghost',
            opacity: ghostOpacity,
            pointerEvents: 'none',
            'data-ghost': 'light',
            'data-testid': `ghost-light-${id}`,
          }
        : { 'data-kind': 'light', 'data-id': id, 'data-testid': `light-${id}` })}
    >
      {!ghost && <circle r={reach} className="lamp-hit" />}
      {light.kind === 'strip' ? (
        <>
          <rect x={-hx} y={-hz} width={hx * 2} height={hz * 2} className={cls} />
          <line x1={0} y1={hz} x2={0} y2={hz + 50} className={cls} />
          {selected && !ghost && (
            <>
              <circle
                cx={hx}
                cy={0}
                r={STRIP_HANDLE}
                data-kind="stripEndA"
                data-id={id}
                className="lamp-handle"
              />
              <circle
                cx={-hx}
                cy={0}
                r={STRIP_HANDLE}
                data-kind="stripEndB"
                data-id={id}
                className="lamp-handle"
              />
            </>
          )}
        </>
      ) : light.kind === 'wall' ? (
        <>
          <rect x={-hx} y={-hz} width={hx * 2} height={hz * 2} className={cls} />
          <line x1={0} y1={hz} x2={0} y2={hz + 70} className={cls} />
        </>
      ) : (
        <>
          <circle r={hx} className={cls} />
          {light.kind === 'pendant' && <circle r={hx * 0.4} className={cls} />}
          {(light.kind === 'floor' || light.kind === 'spot') && (
            <path
              d={`M ${-hx * 0.6} 0 H ${hx * 0.6} M 0 ${-hx * 0.6} V ${hx * 0.6}`}
              className={cls}
            />
          )}
          {light.kind === 'spot' ? (
            <path
              data-testid={`light-aim-${id}`}
              d={`M 0 ${hx} V ${aim} M -45 ${aim - 70} L 0 ${aim} L 45 ${aim - 70}`}
              className={cls}
            />
          ) : (
            <line x1={0} y1={hx} x2={0} y2={hx + 50} className={cls} />
          )}
        </>
      )}
    </g>
  );
});
