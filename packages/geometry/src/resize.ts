import type { AxisRule, Id, Size } from '@rp/schema';

export interface Box1 {
  min: number;
  max: number;
}
export interface Box3 {
  x: Box1;
  y: Box1;
  z: Box1;
}

export interface PartIn {
  id: Id;
  box: Box3;
  resize: { x: AxisRule; y: AxisRule; z: AxisRule };
  splitGroup?: string;
}

export interface ResizeResult {
  parts: Record<Id, Box3>;
  warnings: string[];
}

type Axis = 'x' | 'y' | 'z';
const AXES: Axis[] = ['x', 'y', 'z'];

/** Object-local extents: centred on x and z, standing on y = 0. */
function extent(axis: Axis, length: number): Box1 {
  return axis === 'y' ? { min: 0, max: length } : { min: -length / 2, max: length / 2 };
}

const lengthOf = (size: Size, axis: Axis): number =>
  axis === 'x' ? size.w : axis === 'y' ? size.h : size.d;

function resolveAxis(
  parts: readonly PartIn[],
  axis: Axis,
  oldLen: number,
  newLen: number,
  out: Record<Id, Box3>,
  warnings: string[],
): void {
  const o = extent(axis, oldLen);
  const n = extent(axis, newLen);
  const scale = oldLen === 0 ? 1 : newLen / oldLen;
  const stretch = (p: number) => (p - o.min) * scale + n.min;

  const groups = new Map<string, PartIn[]>();
  for (const p of parts) {
    const g = p.splitGroup;
    if (g && p.resize[axis].mode === 'stretch') groups.set(g, [...(groups.get(g) ?? []), p]);
  }
  // A group with a fixed member on this axis cannot share the width evenly.
  const grouped = new Set<Id>();
  for (const [name, members] of groups) {
    const all = parts.filter((p) => p.splitGroup === name);
    if (all.some((p) => p.resize[axis].mode === 'fixed')) {
      warnings.push(
        `split group "${name}" has a fixed member on ${axis}; it is resized as plain parts`,
      );
      continue;
    }
    if (members.length < 2) continue;
    const sorted = [...members].sort((a, b) => a.box[axis].min - b.box[axis].min);
    const first = sorted[0]!.box[axis].min;
    const last = Math.max(...sorted.map((p) => p.box[axis].max));
    let gaps = 0;
    for (let i = 1; i < sorted.length; i++)
      gaps += sorted[i]!.box[axis].min - sorted[i - 1]!.box[axis].max;
    const span0 = stretch(first);
    const span1 = stretch(last);
    const width = (span1 - span0 - gaps) / sorted.length;
    let cursor = span0;
    sorted.forEach((p, i) => {
      const gap = i === 0 ? 0 : p.box[axis].min - sorted[i - 1]!.box[axis].max;
      cursor += gap;
      out[p.id]![axis] = { min: cursor, max: cursor + width };
      cursor += width;
      grouped.add(p.id);
    });
  }

  for (const p of parts) {
    if (grouped.has(p.id)) continue;
    const b = p.box[axis];
    const rule = p.resize[axis];
    if (rule.mode === 'stretch') {
      out[p.id]![axis] = { min: stretch(b.min), max: stretch(b.max) };
      continue;
    }
    let size = b.max - b.min;
    if (size > newLen) {
      warnings.push(`part ${p.id} is wider than the new ${axis} extent and was clamped`);
      size = newLen;
    }
    if (size < 1) size = 1;
    let min: number;
    if (rule.anchor === 'min') min = n.min + (b.min - o.min);
    else if (rule.anchor === 'max') min = n.max - (o.max - b.max) - size;
    else min = (n.min + n.max) / 2 + ((b.min + b.max) / 2 - (o.min + o.max) / 2) - size / 2;
    out[p.id]![axis] = { min, max: min + size };
  }
}

/**
 * Applies per-axis resize rules when an object's box changes from `oldSize` to `newSize`.
 * Stretch parts scale with the box, fixed parts keep their size against their anchor, and
 * split groups share the stretched span equally while keeping their gaps.
 */
export function resolveResize(
  parts: readonly PartIn[],
  oldSize: Size,
  newSize: Size,
): ResizeResult {
  const out: Record<Id, Box3> = {};
  for (const p of parts) out[p.id] = { x: { ...p.box.x }, y: { ...p.box.y }, z: { ...p.box.z } };
  const warnings: string[] = [];
  for (const axis of AXES) {
    resolveAxis(parts, axis, lengthOf(oldSize, axis), lengthOf(newSize, axis), out, warnings);
  }
  return { parts: out, warnings };
}
