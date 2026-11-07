import type { GrowSide, Wall } from '@rp/schema';
import type { RoomSides } from './rooms';

/**
 * The side a wall's extra thickness goes to. A stored choice wins. Otherwise a wall with rooms on
 * both faces grows on both sides, and a wall with a room on one face grows on the other
 * ("Outside"), so a room's inner size does not change. A wall with no room keeps its centre.
 */
export function growSideOf(wall: Pick<Wall, 'grow'>, roomSides: RoomSides | undefined): GrowSide {
  if (wall.grow) return wall.grow;
  const left = roomSides?.left ?? false;
  const right = roomSides?.right ?? false;
  if (left === right) return 'both';
  return left ? 'right' : 'left';
}
