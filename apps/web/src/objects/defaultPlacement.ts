import { interiorPoint } from '@rp/geometry';
import { useProjectStore } from '../store/projectStore';

/** Where new objects go: a point inside the first room (its centre when that is inside), or the origin when there is none. */
export function defaultPlacement(): { x: number; z: number } {
  const { derived, project } = useProjectStore.getState();
  const firstRoom = Object.values(project.rooms).find((r) => derived.rooms[r.id]);
  const poly = firstRoom ? derived.rooms[firstRoom.id]!.inner : null;
  if (!poly) return { x: 0, z: 0 };
  const p = interiorPoint(poly);
  return { x: p.x, z: p.y };
}
