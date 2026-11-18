import { fromSiteClock, siteClock } from '@rp/geometry';
import {
  MAX_BEAM_ANGLE,
  MAX_KELVIN,
  MIN_BEAM_ANGLE,
  MIN_KELVIN,
  PRESET_KELVIN,
  hasBeamAngle,
  newId,
  type Id,
  type LightKind,
  type LightPreset,
  type LightSource,
  type Project,
} from '@rp/schema';
import type { Draft } from 'immer';
import { hasRooms } from '../objects/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { LIGHT_KIND_LABEL, NEW_BEAM_ANGLE } from './kinds';
import { buildPlaceEnv, poseFor, type LightPose } from './placement';

const state = () => useProjectStore.getState();
const say = (m: string): false => {
  useUiStore.getState().setMessage(m);
  return false;
};

/** A new lamp is on, warm and at this brightness. */
export const DEFAULT_BRIGHTNESS = 0.8;

/** Writes the placement fields; an absent optional field is deleted, never set to undefined. */
function writePose(l: Draft<LightSource>, pose: LightPose): void {
  l.position = pose.position;
  if (pose.yaw === undefined) delete l.yaw;
  else l.yaw = pose.yaw;
  if (pose.roomId === undefined) {
    delete l.roomId;
    delete l.variantId;
  } else {
    l.roomId = pose.roomId;
    if (pose.variantId === undefined) delete l.variantId;
    else l.variantId = pose.variantId;
  }
}

/** Adds a lamp at the plan point; returns its id, or null when there is no room to put it in. */
export function addLight(kind: LightKind, x: number, z: number): Id | null {
  const s = state();
  if (!hasRooms(s.project)) {
    say('Draw a room first, then add lamps to it');
    return null;
  }
  const pose = poseFor(buildPlaceEnv(s.project, s.derived), kind, x, z);
  const light: LightSource = {
    id: newId(),
    kind,
    position: pose.position,
    ...(pose.yaw !== undefined ? { yaw: pose.yaw } : {}),
    ...(pose.roomId !== undefined ? { roomId: pose.roomId } : {}),
    ...(pose.variantId !== undefined ? { variantId: pose.variantId } : {}),
    on: true,
    brightness: DEFAULT_BRIGHTNESS,
    preset: 'warm',
    kelvin: PRESET_KELVIN.warm,
    ...(hasBeamAngle(kind)
      ? { beamAngle: NEW_BEAM_ANGLE[kind === 'pendant' ? 'pendant' : 'spot'] }
      : {}),
  };
  s.commit(`Add ${LIGHT_KIND_LABEL[kind].toLowerCase()}`, (d) => {
    d.lights[light.id] = light;
  });
  return light.id;
}

/** Writes final poses for several lamps in one commit (the end of a drag). */
export function placeLights(poses: Record<Id, LightPose>, label = 'Move lamps'): boolean {
  const entries = Object.entries(poses).filter(([id]) => state().project.lights[id]);
  if (entries.length === 0) return false;
  return state().commit(label, (d) => {
    for (const [id, pose] of entries) writePose(d.lights[id]!, pose);
  });
}

/** Moves lamps by a plan offset (arrow-key nudges); each is placed again at its new point. */
export function moveLights(
  ids: readonly Id[],
  delta: { x: number; z: number },
  label = 'Nudge lamps',
): boolean {
  const s = state();
  const env = buildPlaceEnv(s.project, s.derived);
  const poses: Record<Id, LightPose> = {};
  for (const id of ids) {
    const l = s.project.lights[id];
    if (!l) continue;
    poses[id] = poseFor(env, l.kind, l.position.x + delta.x, l.position.z + delta.z, l.yaw ?? 0);
  }
  return placeLights(poses, label);
}

/** Turns lamps that show an orientation by `deg`; other kinds are left alone. */
export function rotateLights(ids: readonly Id[], deg: number): boolean {
  const lights = state().project.lights;
  const doomed = ids.filter(
    (id) => lights[id] && (lights[id].kind === 'wall' || lights[id].kind === 'strip'),
  );
  if (doomed.length === 0) return false;
  return state().commit('Rotate lamps', (d) => {
    for (const id of doomed) {
      const l = d.lights[id]!;
      l.yaw = ((((l.yaw ?? 0) + deg) % 360) + 360) % 360;
    }
  });
}

type LightPatch = Partial<Pick<LightSource, 'on' | 'brightness' | 'preset' | 'kelvin' | 'yaw'>> & {
  beamAngle?: number | undefined;
};

function assign(l: Draft<LightSource>, patch: LightPatch): void {
  const t = l as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete t[k];
    else t[k] = v;
  }
}

/** Edits fields of one lamp in one commit. */
export function updateLight(id: Id, patch: LightPatch, label = 'Edit lamp'): boolean {
  if (!state().project.lights[id]) return false;
  return state().commit(label, (d) => assign(d.lights[id]!, patch));
}

export const setLightOn = (id: Id, on: boolean): boolean =>
  updateLight(id, { on }, on ? 'Switch lamp on' : 'Switch lamp off');

export const setLightBrightness = (id: Id, brightness: number): boolean =>
  updateLight(
    id,
    { brightness: Math.min(1, Math.max(0, Math.round(brightness * 100) / 100)) },
    'Set lamp brightness',
  );

/** A named preset also sets its temperature; Custom keeps the current one. */
export function setLightPreset(id: Id, preset: LightPreset): boolean {
  if (preset === 'custom') return updateLight(id, { preset }, 'Set lamp colour');
  return updateLight(id, { preset, kelvin: PRESET_KELVIN[preset] }, 'Set lamp colour');
}

/** Picking a temperature by hand makes the preset Custom. */
export const setLightKelvin = (id: Id, kelvin: number): boolean =>
  updateLight(
    id,
    { preset: 'custom', kelvin: Math.min(MAX_KELVIN, Math.max(MIN_KELVIN, Math.round(kelvin))) },
    'Set lamp colour',
  );

export const setLightBeamAngle = (id: Id, deg: number): boolean => {
  const l = state().project.lights[id];
  if (!l || !hasBeamAngle(l.kind)) return false;
  const angle = Math.min(MAX_BEAM_ANGLE, Math.max(MIN_BEAM_ANGLE, Math.round(deg)));
  return updateLight(id, { beamAngle: angle }, 'Set lamp beam angle');
};

export const setLightYaw = (id: Id, deg: number): boolean =>
  updateLight(id, { yaw: ((Math.round(deg) % 360) + 360) % 360 }, 'Rotate lamp');

export function deleteLights(ids: readonly Id[]): boolean {
  const lights = state().project.lights;
  const doomed = ids.filter((id) => lights[id]);
  if (doomed.length === 0) return false;
  return state().commit('Delete lamps', (d) => {
    for (const id of doomed) delete d.lights[id];
  });
}

/* ---- Site, time and mood (project level) --------------------------------------------------- */

type Site = Project['site'];

/** The project's mood, as one history row. */
export function setMood(mood: Project['environment']['mood']): boolean {
  if (state().project.environment.mood === mood) return false;
  return state().commit('Set mood', (d) => {
    d.environment.mood = mood;
  });
}

/** Sets the instant the sun and moon are drawn for (one commit; a drag previews it first). */
export function setDateTime(dateTime: string): boolean {
  return state().commit('Set date and time', (d) => {
    d.site.dateTime = dateTime;
  });
}

/**
 * Sets the site's place or north angle. The site clock keeps showing the same date and time, so
 * moving to another longitude moves the UTC instant with it.
 */
export function setSite(patch: Partial<Pick<Site, 'lat' | 'lng' | 'northDeg'>>): boolean {
  const cur = state().project.site;
  const next = { ...cur, ...patch };
  if (
    next.lat < -90 ||
    next.lat > 90 ||
    next.lng < -180 ||
    next.lng > 180 ||
    next.northDeg < 0 ||
    next.northDeg > 360 ||
    ![next.lat, next.lng, next.northDeg].every(Number.isFinite)
  ) {
    return say('Latitude is -90 to 90, longitude -180 to 180 and north 0 to 360 degrees');
  }
  const lat = Math.round(next.lat * 10000) / 10000;
  const lng = Math.round(next.lng * 10000) / 10000;
  const northDeg = Math.round(next.northDeg);
  const clock = siteClock(cur.dateTime, cur.lng);
  const kept = clock ? fromSiteClock(clock.date, clock.minutes, lng) : null;
  return state().commit('Change site', (d) => {
    d.site.lat = lat;
    d.site.lng = lng;
    d.site.northDeg = northDeg;
    if (kept) d.site.dateTime = kept;
  });
}
