import type { Project } from '@rp/schema';
import { toMetres } from '@rp/units';
import type { Camera } from 'three';

/** Points the orbit camera at the middle of the plan. */
export function frameCamera(camera: Camera, controls: unknown, project: Project): void {
  const pts = Object.values(project.nodes).map((n) => n.pos);
  if (pts.length === 0) return;
  const xs = pts.map((p) => toMetres(p.x));
  const zs = pts.map((p) => toMetres(p.y));
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 3);
  camera.position.set(cx + span * 0.8, span * 1.1, cz + span * 1.3);
  const c = controls as {
    target?: { set: (x: number, y: number, z: number) => void };
    update?: () => void;
  } | null;
  c?.target?.set(cx, 0, cz);
  camera.lookAt(cx, 0, cz);
  c?.update?.();
}
