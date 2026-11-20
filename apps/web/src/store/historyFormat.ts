import type { HistoryEntry, Id, Project } from '@rp/schema';
import { formatLength } from '@rp/units';
import { wallName } from './history';
import type { Derived } from './derived';
import { LIGHT_KIND_LABEL, LIGHT_PRESET_LABEL } from '../lights/kinds';
import { OPENING_KIND_LABEL } from './openingKinds';

/**
 * The current name of each entry target that still exists, by id. A string is the name to show;
 * null means the target exists but has no live name (use the recorded one). Absent means gone.
 */
export type LiveNames = Readonly<Record<Id, string | null>>;

export interface HistoryRowText {
  text: string;
  /** The action label, plus the recorded name when the target was renamed. */
  title: string;
}

type Kind =
  | 'length'
  | 'angle'
  | 'string'
  | 'boolean'
  | 'count'
  | 'percent'
  | 'lumens'
  | 'kelvin'
  | { enum: Words };
type Words = Readonly<Record<string, string>>;

const SIDE: Words = { left: 'Left', right: 'Right' };
const FIELDS: Record<string, [label: string, kind: Kind]> = {
  length: ['Length', 'length'],
  thickness: ['Thickness', 'length'],
  grow: ['Grow side', { enum: { both: 'Both sides', ...SIDE } }],
  'position.y': ['Elevation', 'length'],
  'rotation.y': ['Swivel', 'angle'],
  'rotation.x': ['Tilt', 'angle'],
  'rotation.z': ['Pivot', 'angle'],
  name: ['Name', 'string'],
  design: ['Design', 'string'],
  width: ['Width', 'length'],
  depth: ['Depth', 'length'],
  height: ['Height', 'length'],
  locked: ['Locked', 'boolean'],
  hidden: ['Hidden', 'boolean'],
  kind: ['Type', { enum: OPENING_KIND_LABEL }],
  sill: ['Sill height', 'length'],
  offset: ['Position along wall', 'length'],
  frameWidth: ['Frame width', 'length'],
  frameDepth: ['Frame depth', 'length'],
  swing: ['Swing', { enum: { in: 'Inward', out: 'Outward' } }],
  hinge: ['Hinge', { enum: SIDE }],
  activeLeaf: ['Active leaf', { enum: SIDE }],
  leafSplit: ['Leaf split', 'percent'],
  opacity: ['Opacity', 'percent'],
  panels: ['Panels', 'count'],
  fixedPanel: ['Fixed panel', { enum: { ...SIDE, none: 'None' } }],
  on: ['Power', 'boolean'],
  preset: ['Colour', { enum: LIGHT_PRESET_LABEL }],
  kelvin: ['Temperature', 'kelvin'],
  lumens: ['Brightness', 'lumens'],
  tilt: ['Tilt', 'angle'],
  beamAngle: ['Beam angle', 'angle'],
};

const TRIM = /^faces\.(?:left|right)\.(skirting|crown)\.(height|depth)$/;

function fieldInfo(field: string): [string, Kind] | null {
  const known = FIELDS[field];
  if (known) return known;
  const m = TRIM.exec(field);
  if (!m) return null;
  const kind = m[1] === 'skirting' ? 'Skirting' : 'Crown';
  return [`${kind} ${m[2]}`, 'length'];
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function formatValue(kind: Kind, v: unknown): string | null {
  if (typeof kind === 'object') return typeof v === 'string' ? (kind.enum[v] ?? null) : null;
  switch (kind) {
    case 'length':
      return num(v) ? formatLength(v) : null;
    case 'angle':
      return num(v) ? `${Math.round(v * 10) / 10}°` : null;
    case 'percent':
      return num(v) ? `${v}%` : null;
    case 'lumens':
      return num(v) ? `${Math.round(v)} lm` : null;
    case 'kelvin':
      return num(v) ? `${Math.round(v)} K` : null;
    case 'count':
      return num(v) ? String(v) : null;
    case 'boolean':
      return typeof v === 'boolean' ? (v ? 'On' : 'Off') : null;
    case 'string':
      return typeof v === 'string' ? `"${v}"` : null;
  }
}

/** Planar distance between two points {x, y} (a wall) or {x, z} (an object), in whole mm. */
function distance(a: unknown, b: unknown): number | null {
  const p = a as Record<string, unknown> | null;
  const q = b as Record<string, unknown> | null;
  if (!p || !q || typeof p !== 'object' || typeof q !== 'object') return null;
  const k = 'z' in p && 'z' in q ? 'z' : 'y';
  if (!num(p.x) || !num(q.x) || !num(p[k]) || !num(q[k])) return null;
  return Math.round(Math.hypot(q.x - p.x, q[k] - p[k]));
}

/**
 * The text of one history row: `<Name> · <Field> (<before> → <after>)`, `<Name> · moved <distance>`,
 * `<Name> · Added` or `<Name> · Deleted`; the action label when the entry has nothing better.
 * Never prints raw values it does not understand.
 */
export function formatHistoryRow(entry: HistoryEntry, live: LiveNames): HistoryRowText {
  const { label, targetId, targetName, field } = entry;
  const current = targetId ? live[targetId] : undefined;
  const name = current || targetName;
  const renamed = !!current && !!targetName && current !== targetName;
  const title = renamed ? `${label}\nWas "${targetName}"` : label;
  const row = (text: string): HistoryRowText => ({ text, title });
  if (!name) return row(label);

  if (field === null) {
    if (!targetId) return row(label);
    if (entry.before == null && entry.after != null) return row(`${name} · Added`);
    if (entry.before != null && entry.after == null) return row(`${name} · Deleted`);
    return row(label);
  }
  if (field === 'position') {
    const d = distance(entry.before, entry.after);
    return row(d ? `${name} · moved ${formatLength(d)}` : label);
  }
  const known = fieldInfo(field);
  if (!known) return row(label);
  // A length recorded in centre mode says so, whatever the device shows now.
  const info: [string, Kind] =
    field === 'length' && entry.lengthMode === 'centre'
      ? ['Length (centre line)', known[1]]
      : known;
  const was = formatValue(info[1], entry.before);
  const now = formatValue(info[1], entry.after);
  if (was === null || now === null) return row(label);
  return row(`${name} · ${info[0]} (${was} → ${now})`);
}

/**
 * Current names for the targets of these entries, from one pass over the ids the rows need.
 * Walls are named from the rooms on their faces, read from `derived` rather than recomputed.
 */
export function liveNamesOf(
  entries: readonly HistoryEntry[],
  project: Project,
  derived: Derived,
): Record<Id, string | null> {
  const out: Record<Id, string | null> = {};
  for (const e of entries) {
    const id = e.targetId;
    if (!id || id in out) continue;
    switch (e.targetKind) {
      case 'object':
        if (project.objects[id]) out[id] = project.objects[id].name;
        break;
      case 'room':
        if (project.rooms[id]) out[id] = project.rooms[id].name;
        break;
      case 'opening':
        if (project.openings[id]) out[id] = OPENING_KIND_LABEL[project.openings[id].kind];
        break;
      case 'wall':
        if (project.walls[id]) out[id] = wallName(project, derived, id);
        break;
      case 'ceiling':
        if (project.ceilings[id]) out[id] = null;
        break;
      case 'light':
        if (project.lights[id]) out[id] = LIGHT_KIND_LABEL[project.lights[id].kind];
        break;
    }
  }
  return out;
}

// One formatter per kind of output, shared by every row.
const TIME = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const SHORT_DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const LONG_DATE = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** HH:MM in the viewer's local time. */
export const formatTime = (iso: string): string => TIME.format(new Date(iso));

/** A key that is equal for two timestamps on the same local day. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** "Today", "Yesterday", or a short date (with the year when it is not this year). */
export function dayHeading(iso: string, now: Date = new Date()): string {
  const day = new Date(iso);
  const days = (d: Date) => Math.round(new Date(d).setHours(12, 0, 0, 0) / 86_400_000);
  const ago = days(now) - days(day);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return (day.getFullYear() === now.getFullYear() ? SHORT_DATE : LONG_DATE).format(day);
}
