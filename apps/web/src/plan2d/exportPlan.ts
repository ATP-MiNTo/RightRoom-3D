import { doubleDoorLeaves, partFootprint, slidingPanels, type PartFootprint } from '@rp/geometry';
import { formatArea, formatLength } from '@rp/units';
import {
  openingHinge,
  openingSwing,
  type Id,
  type LightSource,
  type Opening,
  type Part,
  type Project,
  type SceneObject,
  type Vec2,
} from '@rp/schema';
import { PAGE_MARGIN, scaleBarLength, type PageLayout } from '../export/paper';
import { lightHalf } from '../lights/kinds';
import { objectSize } from '../objects/partBox';
import type { Derived } from '../store/derived';
import { gapsOf } from '../store/graph';
import type { LengthMode } from '../store/uiStore';
import { inActiveVariant } from '../store/variants';

/**
 * The plan export drawing: a standalone SVG string built from the project and its derived plan
 * data. Pure: it reads no store, renders no React and touches no DOM, so the same project and
 * options always give the same string. Every style is an SVG attribute, because the SVG is drawn
 * through an `Image`, where page CSS does not apply. The page is in paper mm; the plan is drawn
 * inside one group that maps model mm to paper mm at the layout's scale, so text sizes and line
 * widths are given in paper mm and multiplied by the scale inside that group.
 */

export type PlanData = Pick<Derived, 'footprints' | 'rooms' | 'faceRooms'>;

export interface PlanDrawOptions {
  /** Room-side or centre-line wall lengths, as the plan's Lengths select shows them. */
  lengthMode: LengthMode;
  /** Draw ceiling sections with their height. */
  ceilings: boolean;
  /** Draw lamp symbols. */
  lamps: boolean;
}

export interface PlanSvgOptions extends PlanDrawOptions {
  layout: PageLayout;
  /** The date printed in the title block, already formatted. */
  date: string;
  /** Root `width` and `height` in pixels; omitted, the root is sized in mm. */
  pixels?: { width: number; height: number };
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Text sizes in paper mm, so they read the same at 1:50 and at 1:100. */
export const FONT = {
  title: 4,
  block: 2.4,
  room: 3.2,
  area: 2.2,
  dim: 2.4,
  opening: 1.9,
  object: 1.8,
  ceiling: 1.9,
} as const;

/** Line widths in paper mm. */
const STROKE = { wall: 0.25, symbol: 0.18, thin: 0.12, object: 0.18, frame: 0.3 } as const;

/** Paper mm from a wall's room face to the middle of its room-side length label. */
export const DIM_NUDGE = 6;
/** Paper mm from a wall face to an opening's dimension line, and to its labels. */
const CHAIN_LINE = 1.6;
const CHAIN_TEXT = 3;

const INK = '#1d232b';
const WALL = '#4a5360';
const ROOM = '#edf2fa';
const OBJECT = '#e9e4da';
const MUTED = '#5d6875';
const FONT_FAMILY = 'Helvetica, Arial, sans-serif';

const n = (v: number) => String(Math.round(v * 1000) / 1000);
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const pts = (poly: readonly Vec2[]) => poly.map((p) => `${n(p.x)},${n(p.y)}`).join(' ');

/** Objects the plan export draws: ticked for it, not hidden, not a group shell, in the active design. */
export function exportedObjects(project: Project): SceneObject[] {
  return Object.values(project.objects)
    .filter(
      (o) =>
        o.includeInPlanExport &&
        !o.hidden &&
        !o.childObjectIds &&
        inActiveVariant(project.rooms, o),
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Lamps of the active designs. */
export function exportedLights(project: Project): LightSource[] {
  return Object.values(project.lights)
    .filter((l) => inActiveVariant(project.rooms, l))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const partsOf = (project: Project, o: SceneObject): Part[] =>
  o.partIds.map((p) => project.parts[p]).filter((p): p is Part => !!p);

/** Object-local point to plan point: mirror, then `rotate(-yaw)` as the plan draws it, then move. */
function toPlan(o: SceneObject, p: Vec2): Vec2 {
  const x = o.mirrorX ? -p.x : p.x;
  const a = (-o.rotation.y * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: o.position.x + x * c - p.y * s, y: o.position.z + x * s + p.y * c };
}

/** Every point an object's footprints reach on the plan (a circle by the corners of its box). */
function objectPoints(project: Project, o: SceneObject): Vec2[] {
  return partsOf(project, o).flatMap((part) => {
    const f = partFootprint(part);
    const local =
      f.kind === 'circle'
        ? [
            { x: f.cx - f.r, y: f.cy - f.r },
            { x: f.cx + f.r, y: f.cy - f.r },
            { x: f.cx + f.r, y: f.cy + f.r },
            { x: f.cx - f.r, y: f.cy + f.r },
          ]
        : f.points;
    return local.map((p) => toPlan(o, p));
  });
}

/**
 * The model box the export draws: every wall node and wall footprint, the exported objects'
 * footprints, every ceiling section, and with `lamps` the lamp positions, grown by `pad` mm on
 * each side. Null when there is nothing to draw.
 */
export function planBounds(
  project: Project,
  plan: PlanData,
  options: Pick<PlanDrawOptions, 'lamps'>,
  pad = 0,
): Bounds | null {
  const all: Vec2[] = [];
  for (const node of Object.values(project.nodes)) all.push(node.pos);
  for (const foot of Object.values(plan.footprints)) all.push(...foot);
  for (const o of exportedObjects(project)) all.push(...objectPoints(project, o));
  for (const c of Object.values(project.ceilings)) all.push(...c.polygon);
  if (options.lamps) {
    for (const l of exportedLights(project)) {
      const [hx, hz] = lightHalf(l.kind, l.length);
      const r = Math.max(hx, hz);
      all.push(
        { x: l.position.x - r, y: l.position.z - r },
        { x: l.position.x + r, y: l.position.z + r },
      );
    }
  }
  if (all.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of all) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

/** Even-odd point in polygon. */
export function insidePolygon(p: Vec2, poly: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

export interface WallDimension {
  wallId: Id;
  /** The room whose face is measured, or null for a centre-line length. */
  roomId: Id | null;
  from: Vec2;
  to: Vec2;
  /** Whole mm. */
  length: number;
  /** Unit vector into the room for a room-side length; zero for a centre-line length. */
  normal: Vec2;
}

/**
 * One label per wall length to print. Centre-line mode: every wall once, at its centre line.
 * Room-side mode: every room face of every room (a wall between two rooms has two faces, one per
 * room, and each is a different length), plus the centre-line length of any wall that faces no
 * room, so every wall is labelled.
 */
export function wallDimensions(
  project: Project,
  plan: PlanData,
  lengthMode: LengthMode,
): WallDimension[] {
  const out: WallDimension[] = [];
  const covered = new Set<Id>();
  if (lengthMode === 'inner') {
    for (const roomId of Object.keys(plan.rooms).sort()) {
      const room = plan.rooms[roomId]!;
      for (const e of room.edges) {
        const dx = e.to.x - e.from.x;
        const dy = e.to.y - e.from.y;
        const len = Math.hypot(dx, dy);
        if (Math.round(len) === 0) continue;
        const mid = { x: (e.from.x + e.to.x) / 2, y: (e.from.y + e.to.y) / 2 };
        let normal = { x: -dy / len, y: dx / len };
        if (!insidePolygon({ x: mid.x + normal.x, y: mid.y + normal.y }, room.inner))
          normal = { x: -normal.x, y: -normal.y };
        covered.add(e.wallId);
        out.push({
          wallId: e.wallId,
          roomId,
          from: e.from,
          to: e.to,
          length: Math.round(len),
          normal,
        });
      }
    }
  }
  for (const w of Object.values(project.walls).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (covered.has(w.id)) continue;
    const a = project.nodes[w.startNodeId]?.pos;
    const b = project.nodes[w.endNodeId]?.pos;
    if (!a || !b) continue;
    const length = Math.round(Math.hypot(b.x - a.x, b.y - a.y));
    if (length === 0) continue;
    out.push({ wallId: w.id, roomId: null, from: a, to: b, length, normal: { x: 0, y: 0 } });
  }
  return out;
}

export interface OpeningDimension {
  openingId: Id;
  /** Wall start, unit direction along the wall, unit normal towards the labelled side. */
  origin: Vec2;
  dir: Vec2;
  side: Vec2;
  /** Half the wall thickness. */
  half: number;
  /** Spans along the wall from its start, in order: gap, width, gap (gaps only when known and over 0). */
  spans: { kind: 'gap' | 'width'; from: number; to: number; length: number }[];
}

/**
 * The chain of dimensions along each opening's wall: the gap from the nearest crossing wall's face
 * to the frame on each side, and the opening's width, on the side the door does not swing into,
 * as the plan's gap labels are.
 */
export function openingDimensions(project: Project): OpeningDimension[] {
  const out: OpeningDimension[] = [];
  for (const o of Object.values(project.openings).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const wall = project.walls[o.wallId];
    const a = wall && project.nodes[wall.startNodeId]?.pos;
    const b = wall && project.nodes[wall.endNodeId]?.pos;
    if (!wall || !a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const sign = openingSwing(o) === 'in' ? 1 : -1;
    const side = { x: -dir.y * sign, y: dir.x * sign };
    const gaps = gapsOf(project, o.wallId, o.offset, o.width);
    const spans: OpeningDimension['spans'] = [];
    if (gaps && Math.round(gaps.leftGap) > 0)
      spans.push({
        kind: 'gap',
        from: o.offset - gaps.leftGap,
        to: o.offset,
        length: Math.round(gaps.leftGap),
      });
    spans.push({ kind: 'width', from: o.offset, to: o.offset + o.width, length: o.width });
    if (gaps && Math.round(gaps.rightGap) > 0)
      spans.push({
        kind: 'gap',
        from: o.offset + o.width,
        to: o.offset + o.width + gaps.rightGap,
        length: Math.round(gaps.rightGap),
      });
    out.push({ openingId: o.id, origin: a, dir, side, half: wall.thickness / 2, spans });
  }
  return out;
}

/** A label in model space; `k` is model mm per paper mm. Vertical text reads from the bottom. */
function label(
  x: number,
  y: number,
  text: string,
  sizePaper: number,
  k: number,
  opts: {
    vertical?: boolean;
    weight?: string;
    fill?: string;
    halo?: boolean;
    testid?: string;
  } = {},
): string {
  const size = sizePaper * k;
  const attrs = [
    `x="${n(x)}"`,
    `y="${n(y)}"`,
    `font-family="${FONT_FAMILY}"`,
    `font-size="${n(size)}"`,
    `fill="${opts.fill ?? INK}"`,
    'text-anchor="middle"',
    'dominant-baseline="central"',
  ];
  if (opts.weight) attrs.push(`font-weight="${opts.weight}"`);
  if (opts.halo !== false)
    attrs.push(
      'paint-order="stroke"',
      'stroke="#ffffff"',
      `stroke-width="${n(size * 0.3)}"`,
      'stroke-linejoin="round"',
    );
  if (opts.vertical) attrs.push(`transform="rotate(-90 ${n(x)} ${n(y)})"`);
  if (opts.testid) attrs.push(`data-label="${opts.testid}"`);
  return `<text ${attrs.join(' ')}>${esc(text)}</text>`;
}

const isVertical = (d: Vec2) => Math.abs(d.y) > Math.abs(d.x);

function swingLeaf(hingeU: number, farU: number, side: 1 | -1, k: number, arcThin: boolean) {
  const length = Math.abs(farU - hingeU);
  const tipY = side * length;
  const cross = -tipY * (farU - hingeU);
  const sw = (arcThin ? STROKE.thin : STROKE.symbol) * k;
  return (
    `<line x1="${n(hingeU)}" y1="0" x2="${n(hingeU)}" y2="${n(tipY)}" stroke="${INK}" stroke-width="${n(STROKE.symbol * k)}"/>` +
    `<path d="M ${n(hingeU)} ${n(tipY)} A ${n(length)} ${n(length)} 0 0 ${cross > 0 ? 1 : 0} ${n(farU)} 0" fill="none" stroke="${INK}" stroke-width="${n(sw)}"/>`
  );
}

/** One opening's plan symbol in its wall's frame (u along the wall, y across it), as the plan draws it. */
function openingSymbol(o: Opening, project: Project, k: number): string {
  const wall = project.walls[o.wallId];
  const a = wall && project.nodes[wall.startNodeId]?.pos;
  const b = wall && project.nodes[wall.endNodeId]?.pos;
  if (!wall || !a || !b) return '';
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const h = wall.thickness / 2;
  const side = openingSwing(o) === 'in' ? -1 : 1;
  const u0 = o.offset;
  const u1 = u0 + o.width;
  const hinged = openingHinge(o) === 'right' ? [u1, u0] : [u0, u1];
  const line = (x1: number, y1: number, x2: number, y2: number, w: number = STROKE.symbol) =>
    `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${INK}" stroke-width="${n(w * k)}"/>`;
  const windowLines =
    line(u0, -h / 2, u1, -h / 2) + line(u0, 0, u1, 0) + line(u0, h / 2, u1, h / 2);
  let body: string;
  switch (o.kind) {
    case 'swingDoor':
      body = swingLeaf(hinged[0]!, hinged[1]!, side, k, false);
      break;
    case 'doubleDoor':
      body = doubleDoorLeaves(o)
        .map((l) =>
          swingLeaf(
            u0 + (l.hinge === 'start' ? l.u0 : l.u1),
            u0 + (l.hinge === 'start' ? l.u1 : l.u0),
            side,
            k,
            false,
          ),
        )
        .join('');
      break;
    case 'casementWindow':
      body = windowLines + swingLeaf(hinged[0]!, hinged[1]!, side, k, true);
      break;
    case 'slidingDoor':
    case 'slidingWindow':
      body = slidingPanels(o)
        .map((p) => {
          const y = (p.lane === 0 ? -1 : 1) * (h / 2);
          let s = line(u0 + p.u0, y, u0 + p.u1, y, p.fixed ? STROKE.symbol * 1.6 : STROKE.symbol);
          if (p.slides !== 0) {
            const mid = u0 + (p.u0 + p.u1) / 2;
            const half = Math.min((p.u1 - p.u0) * 0.2, 200);
            const head = Math.min(half, 70);
            const tip = mid + p.slides * half;
            s += `<path d="M ${n(mid - p.slides * half)} 0 L ${n(tip)} 0 M ${n(tip - p.slides * head)} ${n(-head * 0.6)} L ${n(tip)} 0 L ${n(tip - p.slides * head)} ${n(head * 0.6)}" fill="none" stroke="${INK}" stroke-width="${n(STROKE.thin * k)}"/>`;
          }
          return s;
        })
        .join('');
      break;
    default:
      body = windowLines;
  }
  return (
    `<g data-opening="${esc(o.id)}" transform="translate(${n(a.x)} ${n(a.y)}) rotate(${n(angle)})">` +
    `<rect x="${n(u0)}" y="${n(-h)}" width="${n(o.width)}" height="${n(wall.thickness)}" fill="#ffffff"/>` +
    body +
    '</g>'
  );
}

function footprintShape(f: PartFootprint, k: number): string {
  const style = `fill="${OBJECT}" stroke="${INK}" stroke-width="${n(STROKE.object * k)}"`;
  return f.kind === 'circle'
    ? `<circle cx="${n(f.cx)}" cy="${n(f.cy)}" r="${n(f.r)}" ${style}/>`
    : `<polygon points="${pts(f.points)}" ${style}/>`;
}

function objectShape(project: Project, o: SceneObject, k: number): string {
  const parts = partsOf(project, o);
  const size = objectSize(parts);
  const shapes = parts.map((p) => footprintShape(partFootprint(p), k)).join('');
  return (
    `<g data-object="${esc(o.id)}" transform="translate(${n(o.position.x)} ${n(o.position.z)}) rotate(${n(-o.rotation.y)})">` +
    `<g${o.mirrorX ? ' transform="scale(-1 1)"' : ''}>${shapes}</g>` +
    `<line x1="${n(-size.w / 2)}" y1="${n(size.d / 2)}" x2="${n(size.w / 2)}" y2="${n(size.d / 2)}" stroke="${INK}" stroke-width="${n(STROKE.symbol * 1.6 * k)}"/>` +
    '</g>'
  );
}

function lampShape(l: LightSource, k: number): string {
  const [hx, hz] = lightHalf(l.kind, l.length);
  const style = `fill="#fff6d8" stroke="${INK}" stroke-width="${n(STROKE.thin * k)}"`;
  const lines = `stroke="${INK}" stroke-width="${n(STROKE.thin * k)}" fill="none"`;
  const body =
    l.kind === 'strip' || l.kind === 'wall'
      ? `<rect x="${n(-hx)}" y="${n(-hz)}" width="${n(hx * 2)}" height="${n(hz * 2)}" ${style}/>`
      : `<circle r="${n(hx)}" ${style}/><path d="M ${n(-hx * 0.7)} ${n(-hx * 0.7)} L ${n(hx * 0.7)} ${n(hx * 0.7)} M ${n(-hx * 0.7)} ${n(hx * 0.7)} L ${n(hx * 0.7)} ${n(-hx * 0.7)}" ${lines}/>`;
  return `<g data-light="${esc(l.id)}" transform="translate(${n(l.position.x)} ${n(l.position.z)}) rotate(${n(-(l.yaw ?? 0))})">${body}</g>`;
}

/** The area-weighted centroid of a polygon, or its vertex mean when the area is zero. */
function centroid(poly: readonly Vec2[]): Vec2 {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const c = p.x * q.y - q.x * p.y;
    a += c;
    cx += (p.x + q.x) * c;
    cy += (p.y + q.y) * c;
  }
  if (Math.abs(a) < 1e-9) {
    return {
      x: poly.reduce((s, p) => s + p.x, 0) / poly.length,
      y: poly.reduce((s, p) => s + p.y, 0) / poly.length,
    };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

/** The plan box of a set of points. */
function boxOf(points: readonly Vec2[]): Bounds {
  return {
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}

/**
 * Where a room's name goes: its centroid, or when an exported object covers that, the first of
 * four points a quarter of the room's size away (up, down, left, right) that is inside the room
 * and clear of every object.
 */
export function roomLabelPoint(inner: readonly Vec2[], objectBoxes: readonly Bounds[]): Vec2 {
  const c = centroid(inner);
  const box = boxOf(inner);
  const dx = (box.maxX - box.minX) / 4;
  const dy = (box.maxY - box.minY) / 4;
  const clear = (p: Vec2) =>
    !objectBoxes.some((b) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY);
  const candidates = [
    c,
    { x: c.x, y: c.y - dy },
    { x: c.x, y: c.y + dy },
    { x: c.x - dx, y: c.y },
    { x: c.x + dx, y: c.y },
  ];
  return candidates.find((p) => insidePolygon(p, inner) && clear(p)) ?? c;
}

function dimensionLabels(dims: readonly WallDimension[], k: number): string {
  return dims
    .map((d) => {
      const dir = { x: d.to.x - d.from.x, y: d.to.y - d.from.y };
      const mid = { x: (d.from.x + d.to.x) / 2, y: (d.from.y + d.to.y) / 2 };
      const off = d.roomId ? DIM_NUDGE * k : 0;
      return label(
        mid.x + d.normal.x * off,
        mid.y + d.normal.y * off,
        formatLength(d.length),
        FONT.dim,
        k,
        {
          vertical: isVertical(dir),
          testid: `wall-${d.wallId}`,
        },
      );
    })
    .join('');
}

function openingChains(dims: readonly OpeningDimension[], k: number): string {
  const sw = n(STROKE.thin * k);
  return dims
    .map((d) => {
      const at = (u: number, y: number) => ({
        x: d.origin.x + d.dir.x * u + d.side.x * y,
        y: d.origin.y + d.dir.y * u + d.side.y * y,
      });
      const lineY = d.half + CHAIN_LINE * k;
      const textY = d.half + CHAIN_TEXT * k;
      const ticks = new Set<number>();
      for (const s of d.spans) ticks.add(s.from).add(s.to);
      const first = d.spans[0]!.from;
      const last = d.spans[d.spans.length - 1]!.to;
      const p0 = at(first, lineY);
      const p1 = at(last, lineY);
      let out = `<g data-opening-dims="${esc(d.openingId)}"><line x1="${n(p0.x)}" y1="${n(p0.y)}" x2="${n(p1.x)}" y2="${n(p1.y)}" stroke="${INK}" stroke-width="${sw}"/>`;
      for (const u of ticks) {
        const w0 = at(u, d.half);
        const w1 = at(u, lineY + 0.6 * k);
        out += `<line x1="${n(w0.x)}" y1="${n(w0.y)}" x2="${n(w1.x)}" y2="${n(w1.y)}" stroke="${INK}" stroke-width="${sw}"/>`;
      }
      for (const s of d.spans) {
        const m = at((s.from + s.to) / 2, textY);
        out += label(m.x, m.y, formatLength(s.length), FONT.opening, k, {
          vertical: isVertical(d.dir),
          fill: s.kind === 'width' ? INK : MUTED,
          testid: `opening-${d.openingId}-${s.kind}`,
        });
      }
      return `${out}</g>`;
    })
    .join('');
}

/** Ceiling section outlines and heights. */
function ceilingShapes(project: Project, k: number): string {
  return Object.values(project.ceilings)
    .map((c) => {
      const box = c.polygon.reduce(
        (b, p) => ({
          x0: Math.min(b.x0, p.x),
          x1: Math.max(b.x1, p.x),
          y0: Math.min(b.y0, p.y),
          y1: Math.max(b.y1, p.y),
        }),
        { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity },
      );
      const height = c.shape.kind === 'flat' ? c.shape.height : 0;
      return (
        `<polygon points="${pts(c.polygon)}" fill="none" stroke="${MUTED}" stroke-width="${n(STROKE.thin * k)}" stroke-dasharray="${n(1.2 * k)} ${n(0.8 * k)}"/>` +
        label(
          (box.x0 + box.x1) / 2,
          (box.y0 + box.y1) / 2 + FONT.room * 2.2 * k,
          `Ceiling ${formatLength(height)}`,
          FONT.ceiling,
          k,
          {
            fill: MUTED,
          },
        )
      );
    })
    .join('');
}

const ORIENTATION_NAMES = { portrait: 'portrait', landscape: 'landscape' } as const;
const LENGTH_NAMES: Record<LengthMode, string> = {
  inner: 'room face',
  centre: 'centre line',
};

/** Scale bar and title block, in paper mm. */
function titleStrip(project: Project, opts: PlanSvgOptions): string {
  const L = opts.layout;
  const top = L.frame.y + L.frame.h;
  const bottom = L.pageH - PAGE_MARGIN;
  const blockW = 92;
  const bx = L.pageW - PAGE_MARGIN - blockW;
  const text = (x: number, y: number, s: string, size: number, extra = '') =>
    `<text x="${n(x)}" y="${n(y)}" font-family="${FONT_FAMILY}" font-size="${n(size)}" fill="${INK}"${extra}>${esc(s)}</text>`;
  // scale bar: four segments, alternately filled
  const barModel = scaleBarLength(L.scale);
  const barPaper = barModel / L.scale;
  const sx = L.frame.x + 2;
  const sy = top + 7;
  let bar = '';
  for (let i = 0; i < 4; i++) {
    bar += `<rect x="${n(sx + (i * barPaper) / 4)}" y="${n(sy)}" width="${n(barPaper / 4)}" height="1.6" fill="${i % 2 === 0 ? INK : '#ffffff'}" stroke="${INK}" stroke-width="0.15"/>`;
  }
  bar +=
    text(sx, sy + 5, '0', FONT.block * 0.9, ' text-anchor="middle"') +
    text(sx + barPaper, sy + 5, formatLength(barModel), FONT.block * 0.9, ' text-anchor="middle"') +
    text(sx, sy - 1.6, `Scale 1:${L.scale}`, FONT.block * 0.9);
  const rows = [
    `Date ${opts.date}`,
    `Scale 1:${L.scale}   Paper ${L.paper} ${ORIENTATION_NAMES[L.orientation]}`,
    `Lengths: ${LENGTH_NAMES[opts.lengthMode]}`,
  ];
  const block =
    `<rect x="${n(bx)}" y="${n(top + 1.5)}" width="${blockW}" height="${n(bottom - top - 1.5)}" fill="none" stroke="${INK}" stroke-width="0.25"/>` +
    text(bx + 3, top + 6.5, project.name, FONT.title, ' font-weight="bold" data-label="title"') +
    rows.map((r, i) => text(bx + 3, top + 10.2 + i * 2.6, r, FONT.block * 0.85)).join('');
  return `<g data-part="title-strip">${bar}${block}</g>`;
}

/** The whole plan export as an SVG document string. */
export function buildPlanSvg(project: Project, plan: PlanData, opts: PlanSvgOptions): string {
  const L = opts.layout;
  const k = L.scale;
  const rooms = Object.keys(plan.rooms)
    .sort()
    .map((id) => ({ id, d: plan.rooms[id]!, room: project.rooms[id] }));
  const roomFills = rooms
    .map(
      ({ id, d }) =>
        `<polygon data-room="${esc(id)}" points="${pts(d.inner)}" fill="${ROOM}" stroke="none"/>`,
    )
    .join('');
  const objects = exportedObjects(project);
  const objectBoxes = objects.map((o) => boxOf(objectPoints(project, o)));
  const roomNames = rooms
    .map(({ d, room }) => {
      const c = roomLabelPoint(d.inner, objectBoxes);
      return (
        label(c.x, c.y - FONT.area * 0.7 * k, room?.name ?? 'Room', FONT.room, k, {
          weight: 'bold',
        }) +
        label(c.x, c.y + FONT.room * 0.8 * k, formatArea(d.area), FONT.area, k, { fill: MUTED })
      );
    })
    .join('');
  const walls = Object.keys(plan.footprints)
    .sort()
    .map(
      (id) =>
        `<polygon data-wall="${esc(id)}" points="${pts(plan.footprints[id]!)}" fill="${WALL}" stroke="${INK}" stroke-width="${n(STROKE.wall * k)}" stroke-linejoin="miter"/>`,
    )
    .join('');
  const openings = Object.values(project.openings)
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((o) => openingSymbol(o, project, k))
    .join('');
  const objectShapes = objects.map((o) => objectShape(project, o, k)).join('');
  const objectNames = objects
    .map((o) =>
      label(o.position.x, o.position.z, o.name, FONT.object, k, { testid: `object-${o.id}` }),
    )
    .join('');
  const lamps = opts.lamps
    ? exportedLights(project)
        .map((l) => lampShape(l, k))
        .join('')
    : '';
  const ceilings = opts.ceilings ? ceilingShapes(project, k) : '';
  const dims = dimensionLabels(wallDimensions(project, plan, opts.lengthMode), k);
  const chains = openingChains(openingDimensions(project), k);

  const size = opts.pixels
    ? `width="${opts.pixels.width}" height="${opts.pixels.height}"`
    : `width="${n(L.pageW)}mm" height="${n(L.pageH)}mm"`;
  const model = `translate(${n(L.offsetX)} ${n(L.offsetY)}) scale(${1 / k}) translate(${n(-L.originX)} ${n(-L.originY)})`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${n(L.pageW)} ${n(L.pageH)}">` +
    `<rect x="0" y="0" width="${n(L.pageW)}" height="${n(L.pageH)}" fill="#ffffff"/>` +
    `<rect x="${n(L.frame.x)}" y="${n(L.frame.y)}" width="${n(L.frame.w)}" height="${n(L.pageH - 2 * PAGE_MARGIN)}" fill="none" stroke="${INK}" stroke-width="${STROKE.frame}"/>` +
    `<line x1="${n(L.frame.x)}" y1="${n(L.frame.y + L.frame.h)}" x2="${n(L.frame.x + L.frame.w)}" y2="${n(L.frame.y + L.frame.h)}" stroke="${INK}" stroke-width="0.2"/>` +
    `<g data-part="plan" transform="${model}">` +
    roomFills +
    ceilings +
    objectShapes +
    lamps +
    walls +
    openings +
    roomNames +
    objectNames +
    chains +
    dims +
    '</g>' +
    titleStrip(project, opts) +
    '</svg>'
  );
}
