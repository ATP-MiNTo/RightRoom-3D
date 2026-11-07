import { useProjectStore } from '../store/projectStore';

/** Where new objects go: the middle of the first room, or the origin when there is none. */
export function defaultPlacement(): { x: number; z: number } {
  const { derived, project } = useProjectStore.getState();
  const firstRoom = Object.values(project.rooms).find((r) => derived.rooms[r.id]);
  const poly = firstRoom ? derived.rooms[firstRoom.id]!.inner : null;
  if (!poly) return { x: 0, z: 0 };
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  return {
    x: Math.round((Math.min(...xs) + Math.max(...xs)) / 2 / 10) * 10,
    z: Math.round((Math.min(...ys) + Math.max(...ys)) / 2 / 10) * 10,
  };
}
