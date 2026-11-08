import { isDoorKind, type Id, type Opening, type Vec3 } from '@rp/schema';
import type { Mm } from '@rp/units';
import { wallShape, type Topology, type WallShape } from './footprints';
import { subtractHoles } from './holes';
import { doubleDoorLeaves, slidingPanels } from './openingLayout';
import { MeshBuilder, type MeshData } from './mesh';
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
}

export interface WallChunk {
  wallId: Id;
  wall: MeshData;
  trim: MeshData;
  glass: MeshData;
  pieces: WallPiece[];
}

const GLASS_THICKNESS = 6;
const LEAF_THICKNESS = 40;
/** Casement sash bar width, and how far a sliding panel's lane sits off the centre line. */
const SASH_BAR = 45;
const LANE_OFFSET = 30;

/** Box in wall space: u along the centre line, s across (+ = left normal), h up. */
function addWallBox(
  b: MeshBuilder,
  shape: WallShape,
  u0: number,
  u1: number,
  s0: number,
  s1: number,
  h0: number,
  h1: number,
): void {
  const at = (u: number, s: number) => ({
    x: shape.origin.x + shape.d.x * u + shape.n.x * s,
    y: shape.origin.y + shape.d.y * u + shape.n.y * s,
  });
  const p = at(u0, s0);
  const q = at(u1, s1);
  const min: Vec3 = { x: Math.min(p.x, q.x), y: h0, z: Math.min(p.y, q.y) };
  const max: Vec3 = { x: Math.max(p.x, q.x), y: h1, z: Math.max(p.y, q.y) };
  b.box(min, max);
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
  const wall = new MeshBuilder();
  const trim = new MeshBuilder();
  const glass = new MeshBuilder();
  const holes = input.openings.map(holeOf);

  for (const piece of pieces) {
    const base: Rect = { u0: piece.u0, u1: piece.u1, h0: 0, h1: piece.heightMm };
    for (const r of subtractHoles(base, holes))
      addWallBox(wall, shape, r.u0, r.u1, -half, half, r.h0, r.h1);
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
    // how far a second lane sits from the centre line, keeping the thicker slab inside the frame
    const lane = (thick: number): number => Math.max(0, Math.min(LANE_OFFSET, (fd - thick) / 2));
    if (o.kind === 'doubleDoor') {
      const [first, second] = doubleDoorLeaves(o, hi - lo);
      for (const l of [first, second])
        leaf(lo + l.u0, lo + l.u1, 0, LEAF_THICKNESS, trim, h.h0, top);
    } else if (o.kind === 'slidingDoor' || o.kind === 'slidingWindow') {
      const isDoor = o.kind === 'slidingDoor';
      const thick = isDoor ? LEAF_THICKNESS : GLASS_THICKNESS;
      const b = isDoor ? trim : glass;
      const lo0 = isDoor ? h.h0 : h.h0 + fw;
      for (const p of slidingPanels(o, hi - lo))
        leaf(lo + p.u0, lo + p.u1, (p.lane === 0 ? -1 : 1) * lane(thick), thick, b, lo0, top);
    } else if (o.kind === 'casementWindow') {
      // a sash frame inside the frame, with the glass inside the sash
      const bar = SASH_BAR;
      const y0 = h.h0 + fw;
      leaf(lo, lo + bar, 0, LEAF_THICKNESS, trim, y0, top);
      leaf(hi - bar, hi, 0, LEAF_THICKNESS, trim, y0, top);
      leaf(lo + bar, hi - bar, 0, LEAF_THICKNESS, trim, y0, y0 + bar);
      leaf(lo + bar, hi - bar, 0, LEAF_THICKNESS, trim, top - bar, top);
      leaf(lo + bar, hi - bar, 0, GLASS_THICKNESS, glass, y0 + bar, top - bar);
    } else if (door) {
      leaf(lo, hi, 0, LEAF_THICKNESS, trim, h.h0, top);
    } else {
      leaf(lo, hi, 0, GLASS_THICKNESS, glass, h.h0 + fw, top);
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

  return { wallId, wall: wall.build(), trim: trim.build(), glass: glass.build(), pieces };
}
