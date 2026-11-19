import {
  glassCasts,
  hasGlass,
  MAX_OPACITY,
  openingOpacity,
  type Id,
  type Opening,
} from '@rp/schema';
import { wallAxis } from './graph';
import { detectRooms, roomSidesByWall } from './rooms';
import type { GraphIn } from './types';

/** How far inside the exterior face of the wall a sky light sits, mm. */
export const SKY_INSET = 10;

/** The fields of an opening the sky needs. */
export type SkyOpeningIn = Pick<
  Opening,
  'id' | 'wallId' | 'kind' | 'offset' | 'width' | 'height' | 'sill' | 'opacity'
>;

/** A glazed opening in an exterior wall, as a point the sky light shines from. */
export interface SkyOpening {
  id: Id;
  /** Plan position of the light in mm, just inside the exterior face at the opening's centre. */
  x: number;
  y: number;
  /** Height of the opening's centre above the floor, mm. */
  z: number;
  /** Unit plan vector pointing from the exterior face into the room. */
  nx: number;
  ny: number;
  /** The opening's size, mm. */
  width: number;
  height: number;
  /** How opaque the glass is, percent (1 to 99: a solid pane gives no sky light at all). */
  opacity: number;
}

/**
 * The openings that let sky light into a room: glazed ones (windows) whose wall has a room on
 * exactly one face. A face with no room is outside; a wall with a room on both faces is an
 * interior wall, and one with none borders nothing, so openings there admit no sky. A solid pane
 * (opacity 100) admits none either, so it is left out. The light normally sits just inside the
 * exterior face; a pane that casts shadows (see `glassCasts`) would shade it completely, so there
 * it sits just inside the interior face instead, and only the intensity (see the rig) dims it.
 * Output is ordered like `openings`.
 */
export function skyOpenings(g: GraphIn, openings: readonly SkyOpeningIn[]): SkyOpening[] {
  const glazed = openings.filter(
    (o) => hasGlass(o.kind) && openingOpacity(o) < MAX_OPACITY && g.walls[o.wallId],
  );
  if (glazed.length === 0) return [];
  const sides = roomSidesByWall(g, detectRooms(g));
  const out: SkyOpening[] = [];
  for (const o of glazed) {
    const s = sides.get(o.wallId);
    if (!s || s.left === s.right) continue;
    const wall = g.walls[o.wallId]!;
    const a = g.nodes[wall.a];
    if (!a) continue;
    const { d } = wallAxis(g, wall);
    // the right face is on the +n side, n = (-d.y, d.x); the room is on the face that has one
    // (0 - v rather than -v keeps a zero from becoming -0)
    const nx = s.right ? 0 - d.y : d.y;
    const ny = s.right ? d.x : 0 - d.x;
    const u = o.offset + o.width / 2;
    // from the centre line out to the exterior face (or, behind a shadow-casting pane, the
    // interior one), then back in by the inset
    const opacity = openingOpacity(o);
    const back = (wall.thickness / 2 - SKY_INSET) * (glassCasts(opacity) ? -1 : 1);
    out.push({
      id: o.id,
      x: a.x + d.x * u - nx * back,
      y: a.y + d.y * u - ny * back,
      z: o.sill + o.height / 2,
      nx,
      ny,
      width: o.width,
      height: o.height,
      opacity,
    });
  }
  return out;
}
