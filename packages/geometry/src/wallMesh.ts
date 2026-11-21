import {
  isDoorKind,
  openingHinge,
  openingOpacity,
  opacityBucket,
  type Id,
  type Opening,
  type Vec3,
} from '@rp/schema';
import type { Mm } from '@rp/units';
import { wallShape, type Topology, type WallShape } from './footprints';
import { stitchRects, subtractHoles } from './holes';
import { doubleDoorLeaves, slidingPanels } from './openingLayout';
import { BOX_FACES, MeshBuilder, NO_MATERIAL, type BoxFace, type MeshData } from './mesh';
import { wallPieces, type SectionHeight, type WallPiece } from './wallPieces';
import type { GraphIn, Rect } from './types';

export interface OpeningIn {
  id: Id;
  wallId: Id;
  kind: Opening['kind'];
  offset: Mm;
  width: Mm;
  height: Mm;
  sill: Mm;
  frame: { depth: Mm; width: Mm };
  hinge?: Opening['hinge'];
  swing?: Opening['swing'];
  activeLeaf?: Opening['activeLeaf'];
  leafSplit?: Opening['leafSplit'];
  panels?: Opening['panels'];
  fixedPanel?: Opening['fixedPanel'];
  opacity?: Opening['opacity'];
}

export interface FaceTrim {
  skirting?: { height: Mm; depth: Mm };
  crown?: { height: Mm; depth: Mm };
}

export interface WallBuildInput {
  openings: readonly OpeningIn[];
  sections: readonly SectionHeight[];
  /** Per face: does a room lie on that side? Trim is only built where it does. */
  roomSides: { left: boolean; right: boolean };
  faces: { left: FaceTrim; right: FaceTrim };
  /**
   * Material ids applied to the left and right faces. A face with none (or no entry) goes to the
   * `NO_MATERIAL` group, like the ends, top and opening reveals of the wall.
   */
  materials?: { left?: Id; right?: Id };
}

export interface WallChunk {
  wallId: Id;
  /**
   * The wall surface grouped by material id (`NO_MATERIAL` for unassigned surfaces). Only groups
   * that have triangles are present.
   */
  wall: Record<string, MeshData>;
  trim: MeshData;
  /** Door knobs and handles, drawn in a metal colour. */
  hardware: MeshData;
  /**
   * The window panes grouped by opacity bucket (the percent as a string, see `opacityBucket`).
   * Only groups that have triangles are present.
   */
  glass: Record<string, MeshData>;
  /** Every window pane as its box, for the light that passes through it (see `GlassPane`). */
  panes: GlassPane[];
  pieces: WallPiece[];
}

/**
 * One window pane: its axis-aligned box in world mm (plan x and y as x and z, height as y) and
 * its opacity bucket in percent (see `opacityBucket`). Walls are orthogonal, so a pane is always
 * axis-aligned; its thin side is across the wall.
 */
export interface GlassPane {
  min: Vec3;
  max: Vec3;
  bucket: number;
}

/**
 * How far a wall's box reaches into the wall it joins, in mm. Walls tile exactly, so a joint is
 * an edge shared by faces of different boxes, and rasterization can leave a hairline there that
 * shows the bright room behind. Overlapping the two bodies by a hair covers the joint with
 * coplanar faces of the same colour. Only ends that stop inside a neighbour's body reach: the end
 * that grows to a corner's outer edge must not poke out.
 */
export const JOINT_OVERLAP = 2;

const GLASS_THICKNESS = 6;
const LEAF_THICKNESS = 40;
/** Casement sash bar width, and how far a sliding panel's lane sits off the centre line. */
const SASH_BAR = 45;
const LANE_OFFSET = 30;
/** A door knob is a square box this big, centred this high and this far in from the free edge. */
const KNOB_SIZE = 50;
const KNOB_PROTRUDE = 25;
const KNOB_HEIGHT = 1000;
const KNOB_INSET = 60;

/** Box in wall space: u along the centre line, s across (+ = left normal), h up. */
/** The world box (mm) of a span along a wall (u), across it (s) and in height (h). */
function wallBox(
  shape: WallShape,
  u0: number,
  u1: number,
  s0: number,
  s1: number,
  h0: number,
  h1: number,
): { min: Vec3; max: Vec3 } {
  const at = (u: number, s: number) => ({
    x: shape.origin.x + shape.d.x * u + shape.n.x * s,
    y: shape.origin.y + shape.d.y * u + shape.n.y * s,
  });
  const p = at(u0, s0);
  const q = at(u1, s1);
  return {
    min: { x: Math.min(p.x, q.x), y: h0, z: Math.min(p.y, q.y) },
    max: { x: Math.max(p.x, q.x), y: h1, z: Math.max(p.y, q.y) },
  };
}

function addWallBox(
  b: MeshBuilder,
  shape: WallShape,
  u0: number,
  u1: number,
  s0: number,
  s1: number,
  h0: number,
  h1: number,
  faces?: readonly BoxFace[],
): void {
  const { min, max } = wallBox(shape, u0, u1, s0, s1, h0, h1);
  b.box(min, max, faces);
}

const holeOf = (o: OpeningIn): Rect => ({
  u0: o.offset,
  u1: o.offset + o.width,
  h0: o.sill,
  h1: o.sill + o.height,
});

export function buildWallChunk(
  g: GraphIn,
  topo: Topology,
  wallId: Id,
  input: WallBuildInput,
): WallChunk {
  const shape = wallShape(g, topo, wallId);
  const pieces = wallPieces(shape, input.sections);
  const half = shape.thickness / 2;
  // One builder per material id. The wall's right face (+n) and left face (-n) go to the group of
  // their material; the ends, top, bottom and reveals stay in the unassigned group.
  const wallBuilders = new Map<string, MeshBuilder>();
  const wallBuilder = (key: string): MeshBuilder => {
    let b = wallBuilders.get(key);
    if (!b) wallBuilders.set(key, (b = new MeshBuilder()));
    return b;
  };
  const alongX = Math.abs(shape.n.x) > Math.abs(shape.n.y);
  const positive = (alongX ? shape.n.x : shape.n.y) > 0;
  const axis = alongX ? 'x' : 'z';
  const rightFace = `${positive ? '+' : '-'}${axis}` as BoxFace;
  const leftFace = `${positive ? '-' : '+'}${axis}` as BoxFace;
  const rest = BOX_FACES.filter((f) => f !== rightFace && f !== leftFace);
  const rightKey = input.materials?.right ?? NO_MATERIAL;
  const leftKey = input.materials?.left ?? NO_MATERIAL;
  const trim = new MeshBuilder();
  const hardware = new MeshBuilder();
  const glassBuilders = new Map<string, MeshBuilder>();
  const panes: GlassPane[] = [];
  /** A 6 mm pane centred `c` across the wall, drawn in its opacity group and listed in `panes`. */
  const pane = (o: OpeningIn, u0: number, u1: number, c: number, h0: number, h1: number) => {
    const bucket = opacityBucket(openingOpacity(o));
    const key = String(bucket);
    let b = glassBuilders.get(key);
    if (!b) glassBuilders.set(key, (b = new MeshBuilder()));
    const half = GLASS_THICKNESS / 2;
    addWallBox(b, shape, u0, u1, c - half, c + half, h0, h1);
    panes.push({ ...wallBox(shape, u0, u1, c - half, c + half, h0, h1), bucket });
  };
  const holes = input.openings.map(holeOf);
  const gw = g.walls[wallId]!;
  const joined = (nodeId: Id): boolean => (topo.get(nodeId)?.length ?? 0) > 1;
  const uMin = -shape.extStart;
  const uMax = shape.length + shape.extEnd;
  const reachStart = joined(gw.a) && shape.extStart <= 0 ? JOINT_OVERLAP : 0;
  const reachEnd = joined(gw.b) && shape.extEnd <= 0 ? JOINT_OVERLAP : 0;

  // Pieces of one height are one run: a box per piece would leave a joint, where hairlines show,
  // on a wall that is flat there.
  const runs: Rect[] = [];
  for (const piece of pieces) {
    const last = runs.at(-1);
    if (last && last.h1 === piece.heightMm && last.u1 === piece.u0) last.u1 = piece.u1;
    else runs.push({ u0: piece.u0, u1: piece.u1, h0: 0, h1: piece.heightMm });
  }

  for (const base of runs) {
    for (const r of stitchRects(subtractHoles(base, holes))) {
      const u0 = r.u0 === uMin ? r.u0 - reachStart : r.u0;
      const u1 = r.u1 === uMax ? r.u1 + reachEnd : r.u1;
      const box = [shape, u0, u1, -half, half, r.h0, r.h1] as const;
      addWallBox(wallBuilder(rightKey), ...box, [rightFace]);
      addWallBox(wallBuilder(leftKey), ...box, [leftFace]);
      addWallBox(wallBuilder(NO_MATERIAL), ...box, rest);
    }
  }

  for (const o of input.openings) {
    const fw = o.frame.width;
    const fd = Math.min(o.frame.depth, shape.thickness);
    const h = holeOf(o);
    const s0 = -fd / 2;
    const s1 = fd / 2;
    const door = isDoorKind(o.kind);
    // jambs, head, and a sill rail for windows
    addWallBox(trim, shape, h.u0, h.u0 + fw, s0, s1, h.h0, h.h1);
    addWallBox(trim, shape, h.u1 - fw, h.u1, s0, s1, h.h0, h.h1);
    addWallBox(trim, shape, h.u0 + fw, h.u1 - fw, s0, s1, h.h1 - fw, h.h1);
    if (!door) addWallBox(trim, shape, h.u0 + fw, h.u1 - fw, s0, s1, h.h0, h.h0 + fw);
    const lo = h.u0 + fw;
    const hi = h.u1 - fw;
    const top = h.h1 - fw;
    const leaf = (
      u0: number,
      u1: number,
      c: number,
      thick: number,
      b: MeshBuilder,
      h0: number,
      h1: number,
    ) => addWallBox(b, shape, u0, u1, c - thick / 2, c + thick / 2, h0, h1);
    // A knob on both faces of a leaf: one box through it, near the free edge `edge`, which is at
    // the high-u end of the leaf when `dir` is 1 and at the low-u end when it is -1. Leaves too
    // narrow for it, or too short, go without.
    const knob = (edge: number, dir: 1 | -1, width: number, c: number, h0: number, h1: number) => {
      if (width < KNOB_SIZE + 2 * KNOB_INSET || h1 - h0 < KNOB_SIZE) return;
      const u = edge - dir * (KNOB_INSET + KNOB_SIZE / 2);
      const half = KNOB_SIZE / 2;
      const y = Math.min(Math.max(KNOB_HEIGHT, h0 + half), h1 - half);
      const reach = LEAF_THICKNESS / 2 + KNOB_PROTRUDE;
      addWallBox(hardware, shape, u - half, u + half, c - reach, c + reach, y - half, y + half);
    };
    // how far a second lane sits from the centre line, keeping the thicker slab inside the frame
    const lane = (thick: number): number => Math.max(0, Math.min(LANE_OFFSET, (fd - thick) / 2));
    if (o.kind === 'doubleDoor') {
      const [first, second] = doubleDoorLeaves(o, hi - lo);
      for (const l of [first, second])
        leaf(lo + l.u0, lo + l.u1, 0, LEAF_THICKNESS, trim, h.h0, top);
      // the knobs sit at the meeting edge, away from both hinges
      knob(lo + first.u1, 1, first.u1 - first.u0, 0, h.h0, top);
      knob(lo + second.u0, -1, second.u1 - second.u0, 0, h.h0, top);
    } else if (o.kind === 'slidingDoor' || o.kind === 'slidingWindow') {
      const isDoor = o.kind === 'slidingDoor';
      const thick = isDoor ? LEAF_THICKNESS : GLASS_THICKNESS;
      const lo0 = isDoor ? h.h0 : h.h0 + fw;
      for (const p of slidingPanels(o, hi - lo)) {
        const c = (p.lane === 0 ? -1 : 1) * lane(thick);
        if (isDoor) leaf(lo + p.u0, lo + p.u1, c, thick, trim, lo0, top);
        else pane(o, lo + p.u0, lo + p.u1, c, lo0, top);
        // a handle on the leading edge of a panel that slides
        if (isDoor && !p.fixed)
          knob(lo + (p.slides < 0 ? p.u0 : p.u1), p.slides < 0 ? -1 : 1, p.u1 - p.u0, c, lo0, top);
      }
    } else if (o.kind === 'casementWindow') {
      // a sash frame inside the frame, with the glass inside the sash
      const bar = SASH_BAR;
      const y0 = h.h0 + fw;
      leaf(lo, lo + bar, 0, LEAF_THICKNESS, trim, y0, top);
      leaf(hi - bar, hi, 0, LEAF_THICKNESS, trim, y0, top);
      leaf(lo + bar, hi - bar, 0, LEAF_THICKNESS, trim, y0, y0 + bar);
      leaf(lo + bar, hi - bar, 0, LEAF_THICKNESS, trim, top - bar, top);
      pane(o, lo + bar, hi - bar, 0, y0 + bar, top - bar);
    } else if (door) {
      leaf(lo, hi, 0, LEAF_THICKNESS, trim, h.h0, top);
      // the knob is on the side away from the hinge: the hinge is at the wall-start end for 'left'
      const left = openingHinge(o) === 'left';
      knob(left ? hi : lo, left ? 1 : -1, hi - lo, 0, h.h0, top);
    } else {
      pane(o, lo, hi, 0, h.h0 + fw, top);
    }
  }

  const doorHoles = input.openings.filter((o) => isDoorKind(o.kind)).map(holeOf);
  const sides: ['left' | 'right', number][] = [
    // The schema's "left" is the visual left of start -> end, i.e. -n in plan space.
    ['left', -1],
    ['right', 1],
  ];
  for (const [side, sign] of sides) {
    if (!input.roomSides[side]) continue;
    const { skirting, crown } = input.faces[side];
    if (skirting) {
      const strip: Rect = { u0: 0, u1: shape.length, h0: 0, h1: skirting.height };
      const range = sign > 0 ? [half, half + skirting.depth] : [-half - skirting.depth, -half];
      for (const r of subtractHoles(strip, doorHoles))
        addWallBox(trim, shape, r.u0, r.u1, range[0]!, range[1]!, r.h0, r.h1);
    }
    if (crown) {
      const range = sign > 0 ? [half, half + crown.depth] : [-half - crown.depth, -half];
      for (const piece of pieces) {
        // the strip never reaches the floor: it stays below the ceiling piece's own height
        const crownHeight = Math.max(1, Math.min(crown.height, piece.heightMm - 1));
        const u0 = Math.max(0, piece.u0);
        const u1 = Math.min(shape.length, piece.u1);
        if (u1 > u0)
          addWallBox(
            trim,
            shape,
            u0,
            u1,
            range[0]!,
            range[1]!,
            piece.heightMm - crownHeight,
            piece.heightMm,
          );
      }
    }
  }

  const wall: Record<string, MeshData> = {};
  for (const [key, b] of wallBuilders) {
    const mesh = b.build();
    if (mesh.indices.length > 0) wall[key] = mesh;
  }
  const glass: Record<string, MeshData> = {};
  for (const [key, b] of glassBuilders) {
    const mesh = b.build();
    if (mesh.indices.length > 0) glass[key] = mesh;
  }
  return { wallId, wall, trim: trim.build(), hardware: hardware.build(), glass, panes, pieces };
}
