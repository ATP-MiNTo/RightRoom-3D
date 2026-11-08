import type { Opening, Vec2 } from '@rp/schema';
import { hasLeaves, openingHinge, openingSwing } from '@rp/schema';
import { wallAxis } from './graph';
import { doubleDoorLeaves } from './openingLayout';
import type { GraphIn, Poly } from './types';

/** The fields of a door that decide where it swings. */
export type SwingIn = Pick<
  Opening,
  'wallId' | 'kind' | 'offset' | 'width' | 'swing' | 'hinge' | 'activeLeaf' | 'leafSplit'
>;

/** Height of the swing sectors above the floor, in mm. */
export const SWING_FLOOR_Y = 2;
/** Arc segments in a quarter circle. */
const ARC_SEGMENTS = 16;

/** Only swing doors and double doors leave a mark on the floor; casement windows swing above it. */
export const hasFloorSwing = (kind: Opening['kind']): boolean =>
  kind === 'swingDoor' || kind === 'doubleDoor';

/**
 * A quarter-circle sector: from the hinge, a leaf of `radius` lying along the wall towards
 * `along` (+1 or -1 along the wall direction) swings 90 degrees to stand across the wall on the
 * `side` (+1 for the +n side). Returns the hinge and the arc points, a convex fan.
 */
export function swingSector(
  hinge: Vec2,
  d: Vec2,
  along: 1 | -1,
  side: 1 | -1,
  radius: number,
): Poly {
  const n = { x: -d.y * side, y: d.x * side };
  const closed = { x: d.x * along, y: d.y * along };
  const pts: Poly = [{ x: hinge.x, y: hinge.y }];
  for (let i = 0; i <= ARC_SEGMENTS; i++) {
    const t = ((Math.PI / 2) * i) / ARC_SEGMENTS;
    const c = Math.cos(t);
    const s = Math.sin(t);
    pts.push({
      x: hinge.x + radius * (c * closed.x + s * n.x),
      y: hinge.y + radius * (c * closed.y + s * n.y),
    });
  }
  return pts;
}

/** One sector per swing door, and one per leaf of a double door, in plan coordinates. */
export function swingSectors(g: GraphIn, openings: readonly SwingIn[]): Poly[] {
  const out: Poly[] = [];
  for (const o of openings) {
    if (!hasFloorSwing(o.kind)) continue;
    const wall = g.walls[o.wallId];
    if (!wall) continue;
    const a = g.nodes[wall.a];
    if (!a) continue;
    const { d } = wallAxis(g, wall);
    const side = openingSwing(o) === 'in' ? -1 : 1;
    const at = (u: number): Vec2 => ({ x: a.x + d.x * u, y: a.y + d.y * u });
    if (hasLeaves(o.kind)) {
      for (const leaf of doubleDoorLeaves(o)) {
        const fromStart = leaf.hinge === 'start';
        out.push(
          swingSector(
            at(o.offset + (fromStart ? leaf.u0 : leaf.u1)),
            d,
            fromStart ? 1 : -1,
            side,
            leaf.u1 - leaf.u0,
          ),
        );
      }
    } else {
      const fromStart = openingHinge(o) === 'left';
      out.push(
        swingSector(at(o.offset + (fromStart ? 0 : o.width)), d, fromStart ? 1 : -1, side, o.width),
      );
    }
  }
  return out;
}
