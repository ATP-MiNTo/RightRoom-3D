import type { Id, Project, Vec2 } from '@rp/schema';
import { partBox } from '../objects/partBox';

/** Topmost part of an object under a plan point (object yaw respected), for double-click drill-in. */
export function partAtPoint(p: Project, objectId: Id, mm: Vec2): Id | null {
  const o = p.objects[objectId];
  if (!o) return null;
  const t = (o.rotation.y * Math.PI) / 180;
  const dx = mm.x - o.position.x;
  const dz = mm.y - o.position.z;
  // into object-local x / z (inverse of the yaw used for rendering)
  const rx = dx * Math.cos(t) - dz * Math.sin(t);
  const lx = o.mirrorX ? -rx : rx;
  const lz = dx * Math.sin(t) + dz * Math.cos(t);
  let best: { id: Id; top: number } | null = null;
  for (const pid of o.partIds) {
    const part = p.parts[pid];
    if (!part) continue;
    const b = partBox(part);
    if (
      lx >= b.x.min &&
      lx <= b.x.max &&
      lz >= b.z.min &&
      lz <= b.z.max &&
      (!best || b.y.max > best.top)
    )
      best = { id: pid, top: b.y.max };
  }
  return best?.id ?? null;
}
