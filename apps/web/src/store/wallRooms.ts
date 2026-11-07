import { growSideOf, wallAxis } from '@rp/geometry';
import type { Id, Project } from '@rp/schema';
import type { Derived } from './derived';
import { graphOf } from './graph';

export interface FaceLabels {
  left: string;
  right: string;
  /** The resolved label of the Automatic option, for example "Outside" or "Both sides". */
  auto: string;
}

const roomName = (p: Project, roomId: Id | null | undefined): string | null =>
  roomId ? (p.rooms[roomId]?.name ?? '') : null;

/** Names of the rooms on a wall's left and right faces; null where the face has no room. */
export function roomNamesOnFaces(
  p: Project,
  derived: Derived,
  wallId: Id,
): [left: string | null, right: string | null] {
  const f = derived.faceRooms.get(wallId);
  return [roomName(p, f?.left), roomName(p, f?.right)];
}

/** Where a face looks on screen (y points down), given the wall direction. */
function compass(p: Project, wallId: Id, face: 'left' | 'right'): string {
  const g = graphOf(p);
  const { d } = wallAxis(g, g.walls[wallId]!);
  const n = face === 'left' ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x };
  if (n.x !== 0) return n.x < 0 ? 'Left' : 'Right';
  return n.y < 0 ? 'Top' : 'Bottom';
}

/**
 * The names of the two ends of a wall by where they look on screen: Left or Right for a
 * horizontal wall, Top or Bottom for a vertical one. `start` is the wall's start node end.
 */
export function endLabels(p: Project, wallId: Id): { start: string; end: string } {
  const g = graphOf(p);
  const { d } = wallAxis(g, g.walls[wallId]!);
  if (d.x !== 0) return d.x > 0 ? { start: 'Left', end: 'Right' } : { start: 'Right', end: 'Left' };
  return d.y > 0 ? { start: 'Top', end: 'Bottom' } : { start: 'Bottom', end: 'Top' };
}

/** The Grow picker labels, from the same room-per-face data the default grow side uses. */
export function faceLabels(p: Project, derived: Derived, wallId: Id): FaceLabels {
  const wall = p.walls[wallId];
  if (!wall) return { left: '', right: '', auto: '' };
  const names = roomNamesOnFaces(p, derived, wallId);
  const label = (face: 'left' | 'right'): string => {
    const name = names[face === 'left' ? 0 : 1];
    if (name !== null) return name === '' ? 'Unnamed room side' : `${name} side`;
    if (names[face === 'left' ? 1 : 0] !== null) return 'Outside';
    return `${compass(p, wallId, face)} side`;
  };
  let left = label('left');
  let right = label('right');
  if (left === right) {
    left = `${left} (${compass(p, wallId, 'left')})`;
    right = `${right} (${compass(p, wallId, 'right')})`;
  }
  const resolved = growSideOf({}, derived.roomSides.get(wallId));
  return {
    left,
    right,
    auto: resolved === 'both' ? 'Both sides' : resolved === 'left' ? left : right,
  };
}

/** Names a wall for a message by the rooms on its faces. */
export function wallPhrase(p: Project, derived: Derived, wallId: Id): string {
  const names = roomNamesOnFaces(p, derived, wallId)
    .filter((n): n is string => n !== null)
    .map((n) => n || 'Unnamed room');
  if (names.length === 0) return 'a wall on this line';
  if (names.length === 1) return `the ${names[0]} wall`;
  return `the wall between ${names[0]} and ${names[1]}`;
}
