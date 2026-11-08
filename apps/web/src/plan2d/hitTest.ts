import type { Id, Project, Vec2 } from '@rp/schema';
import { objectSize, partBox } from '../objects/partBox';
import { extentOf } from '../objects/transform';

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
  const parts = o.partIds.flatMap((pid) => (p.parts[pid] ? [p.parts[pid]] : []));
  // a leaning object is hit anywhere in its conservative plan box, which is wider than its parts
  const size = objectSize(parts);
  const ext = extentOf(size, o.rotation);
  const padX = Math.max(0, (ext.w - size.w) / 2);
  const padZ = Math.max(0, (ext.d - size.d) / 2);
  let best: { id: Id; top: number } | null = null;
  for (const part of parts) {
    const pid = part.id;
    const b = partBox(part);
    if (
      lx >= b.x.min - padX &&
      lx <= b.x.max + padX &&
      lz >= b.z.min - padZ &&
      lz <= b.z.max + padZ &&
      (!best || b.y.max > best.top)
    )
      best = { id: pid, top: b.y.max };
  }
  return best?.id ?? null;
}
