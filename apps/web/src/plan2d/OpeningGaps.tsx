import { memo } from 'react';
import { formatLength } from '@rp/units';
import { openingSwing, type Id, type Vec2 } from '@rp/schema';
import { useShallow } from 'zustand/react/shallow';
import { useDragStore } from '../store/dragStore';
import { gapsOf } from '../store/graph';
import { useProjectStore } from '../store/projectStore';
import { useOpening, useWall } from '../store/selectors';
import { useUiStore } from '../store/uiStore';

/**
 * The two gap dimensions of an opening: from each side of its frame to the inner face of the
 * nearest crossing wall. Drawn while the opening is selected or dragged, from the drag preview
 * offset when there is one. Built in plan coordinates so the labels stay upright.
 */
export const OpeningGaps = memo(function OpeningGaps({ id }: { id: Id }) {
  const o = useOpening(id);
  const wall = useWall(o?.wallId ?? '');
  const a = useProjectStore((s) => (wall ? s.project.nodes[wall.startNodeId]?.pos : undefined));
  const b = useProjectStore((s) => (wall ? s.project.nodes[wall.endNodeId]?.pos : undefined));
  const selected = useUiStore(
    (s) => s.selection.kind === 'opening' && s.selection.ids.includes(id),
  );
  const preview = useDragStore((s) => s.openingOffsets[id]);
  const offset = preview ?? o?.offset ?? 0;
  const gaps = useProjectStore(
    useShallow((s) =>
      o && (selected || preview !== undefined)
        ? gapsOf(s.project, o.wallId, offset, o.width)
        : null,
    ),
  );
  const left = gaps?.leftGap;
  const right = gaps?.rightGap;
  if (!o || !wall || !a || !b || left === undefined || right === undefined) return null;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const d = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const n = { x: -d.y, y: d.x };
  // on the side the door does not swing into
  const side = openingSwing(o) === 'in' ? 1 : -1;
  const half = wall.thickness / 2;
  const at = (u: number, y: number): Vec2 => ({
    x: a.x + d.x * u + n.x * y,
    y: a.y + d.y * u + n.y * y,
  });
  const dimY = side * (half + 220);
  const spans = [
    { key: 'start', from: offset - left, to: offset, gap: left },
    { key: 'end', from: offset + o.width, to: offset + o.width + right, gap: right },
  ];
  return (
    <g pointerEvents="none" data-testid={`opening-gaps-${id}`}>
      {spans.map((s) => {
        const p0 = at(s.from, dimY);
        const p1 = at(s.to, dimY);
        const mid = at((s.from + s.to) / 2, dimY + side * 120);
        return (
          <g key={s.key}>
            {[s.from, s.to].map((u) => {
              const w0 = at(u, side * half);
              const w1 = at(u, dimY + side * 60);
              return (
                <line
                  key={u}
                  x1={w0.x}
                  y1={w0.y}
                  x2={w1.x}
                  y2={w1.y}
                  className="measure-line gap-witness"
                />
              );
            })}
            <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} className="measure-line gap-dimension" />
            <text
              x={mid.x}
              y={mid.y}
              className="dim-label"
              textAnchor="middle"
              dominantBaseline="middle"
              data-testid={`opening-gap-label-${s.key}`}
            >
              {formatLength(Math.round(s.gap))}
            </text>
          </g>
        );
      })}
    </g>
  );
});
