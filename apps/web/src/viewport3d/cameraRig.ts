import { WALK_EYE_HEIGHT, walkStart } from '@rp/geometry';
import type { Project, Vec2 } from '@rp/schema';
import { toMetres } from '@rp/units';
import type { Camera } from 'three';
import { projectBounds, type Bounds } from '../lights/rig';
import type { RoomDerived } from '../store/derived';
import type { CameraMode } from '../store/uiStore';

interface Target {
  target?: { set: (x: number, y: number, z: number) => void };
  update?: () => void;
}

/**
 * The camera's up vector for each mode. The top-down view looks straight down with world -z (plan
 * up) at the top of the screen, so plan +y points down the screen as in the 2D plan.
 */
export const CAMERA_UP: Record<CameraMode, readonly [number, number, number]> = {
  orbit: [0, 1, 0],
  top: [0, 0, -1],
  walk: [0, 1, 0],
};

/**
 * Sets the camera's up vector for a mode. It must run before the orbit controls of that mode are
 * created, because they read the up vector once, when they are made.
 */
export function prepareCamera(camera: Camera, mode: CameraMode): void {
  camera.up.set(...CAMERA_UP[mode]);
}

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
  const c = controls as Target | null;
  c?.target?.set(cx, 0, cz);
  camera.lookAt(cx, 0, cz);
  c?.update?.();
}

/**
 * Where the top-down camera stands, in metres: over the middle of the bounds, high enough that a
 * perspective camera with this vertical field of view and aspect sees the whole box. The plan's
 * depth (z) runs up the screen and its width (x) across, and the fit is measured at the top of
 * the bounds, which is nearer the camera than the floor.
 */
export function topDownView(
  bounds: Bounds,
  fovDeg: number,
  aspect: number,
): { x: number; z: number; height: number } {
  const halfW = (bounds.maxX - bounds.minX) / 2;
  const halfD = (bounds.maxZ - bounds.minZ) / 2;
  const tan = Math.tan((fovDeg * Math.PI) / 360);
  const distance = Math.max(halfD, halfW / (aspect > 0 ? aspect : 1)) / tan;
  return {
    x: toMetres((bounds.minX + bounds.maxX) / 2),
    z: toMetres((bounds.minZ + bounds.maxZ) / 2),
    height: toMetres(bounds.top + distance),
  };
}

/** Puts the camera straight above the project, looking down, with the whole plan in view. */
export function frameTop(camera: Camera, controls: unknown, project: Project): void {
  const lens = camera as Camera & { fov?: number; aspect?: number };
  const v = topDownView(projectBounds(project), lens.fov ?? 50, lens.aspect ?? 1);
  camera.position.set(v.x, v.height, v.z);
  const c = controls as Target | null;
  c?.target?.set(v.x, 0, v.z);
  camera.lookAt(v.x, 0, v.z);
  c?.update?.();
}

/** The walk camera's start: a plan point (mm) and the yaw (three.js `rotation.y`, radians). */
export interface WalkPose {
  x: number;
  y: number;
  yaw: number;
}

/**
 * The walk start: the middle of the largest room, looking along its longer side; the middle of
 * the project when there is no room. A plan direction (dx, dy) is world (dx, 0, dy), and a camera
 * with yaw `a` looks along (-sin a, 0, -cos a).
 */
export function walkPose(project: Project, rooms: Record<string, RoomDerived>): WalkPose {
  const b = projectBounds(project);
  const centre: Vec2 = { x: (b.minX + b.maxX) / 2, y: (b.minZ + b.maxZ) / 2 };
  const { pos, dir } = walkStart(Object.values(rooms), centre);
  return { x: pos.x, y: pos.y, yaw: Math.atan2(-dir.x, -dir.y) };
}

/** Eye height of the walk camera in metres. */
export const WALK_EYE_M = toMetres(WALK_EYE_HEIGHT);
