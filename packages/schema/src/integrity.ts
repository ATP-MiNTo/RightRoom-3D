import { LIGHT_KINDS } from './lights';
import { parseFaceKey } from './faces';
import { MAX_OPACITY, MIN_OPACITY } from './openings';
import type { Project } from './types';

/** Referential and geometric sanity checks that zod's shape validation cannot express. */
export function checkIntegrity(p: Project): string[] {
  const problems: string[] = [];
  const seenPairs = new Map<string, string>();

  for (const n of Object.values(p.nodes)) {
    if (!p.levels[n.levelId]) problems.push(`node ${n.id}: unknown level ${n.levelId}`);
  }
  for (const w of Object.values(p.walls)) {
    if (!p.levels[w.levelId]) problems.push(`wall ${w.id}: unknown level ${w.levelId}`);
    if (!p.nodes[w.startNodeId]) problems.push(`wall ${w.id}: unknown start node ${w.startNodeId}`);
    if (!p.nodes[w.endNodeId]) problems.push(`wall ${w.id}: unknown end node ${w.endNodeId}`);
    if (w.thickness % 2 !== 0 || w.thickness < 20) {
      problems.push(`wall ${w.id}: thickness ${w.thickness} must be even and at least 20`);
    }
    const key = [w.startNodeId, w.endNodeId].sort().join('|');
    const other = seenPairs.get(key);
    if (other) problems.push(`wall ${w.id}: same endpoints as wall ${other}`);
    else seenPairs.set(key, w.id);
  }
  for (const r of Object.values(p.rooms)) {
    for (const wid of r.wallIds) {
      if (!p.walls[wid]) problems.push(`room ${r.id}: unknown wall ${wid}`);
    }
    if (!r.variantIds.includes(r.activeVariantId)) {
      problems.push(`room ${r.id}: active variant ${r.activeVariantId} is not in variantIds`);
    }
    for (const vid of r.variantIds) {
      if (!p.variants[vid]) problems.push(`room ${r.id}: unknown variant ${vid}`);
    }
  }
  for (const v of Object.values(p.variants)) {
    if (!p.rooms[v.roomId]) problems.push(`variant ${v.id}: unknown room ${v.roomId}`);
    for (const key of Object.keys(v.faceMaterials)) {
      const face = parseFaceKey(key);
      if (!face) {
        problems.push(`variant ${v.id}: face material key "${key}" is not <wallId>:<left|right>`);
      } else if (!p.walls[face.wallId]) {
        problems.push(`variant ${v.id}: face material for unknown wall ${face.wallId}`);
      }
    }
  }
  for (const o of Object.values(p.openings)) {
    const w = p.walls[o.wallId];
    if (!w) {
      problems.push(`opening ${o.id}: unknown wall ${o.wallId}`);
      continue;
    }
    const a = p.nodes[w.startNodeId];
    const b = p.nodes[w.endNodeId];
    if (!a || !b) continue;
    const length = Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y);
    if (o.offset < 0 || o.offset + o.width > length) {
      problems.push(`opening ${o.id}: lies outside wall ${w.id}`);
    }
    if (
      o.leafSplit !== undefined &&
      (!Number.isInteger(o.leafSplit) || o.leafSplit < 50 || o.leafSplit > 80)
    ) {
      problems.push(
        `opening ${o.id}: leaf split ${o.leafSplit} is not a whole number from 50 to 80`,
      );
    }
    if (
      o.opacity !== undefined &&
      (!Number.isInteger(o.opacity) || o.opacity < MIN_OPACITY || o.opacity > MAX_OPACITY)
    ) {
      problems.push(
        `opening ${o.id}: opacity ${o.opacity} is not a whole number from ${MIN_OPACITY} to ${MAX_OPACITY}`,
      );
    }
    if (o.panels !== undefined && ![2, 3, 4].includes(o.panels)) {
      problems.push(`opening ${o.id}: ${o.panels} panels is not 2, 3 or 4`);
    }
  }
  for (const c of Object.values(p.ceilings)) {
    if (!p.levels[c.levelId]) problems.push(`ceiling ${c.id}: unknown level ${c.levelId}`);
  }
  for (const o of Object.values(p.objects)) {
    if (o.roomId !== undefined && !p.rooms[o.roomId])
      problems.push(`object ${o.id}: unknown room ${o.roomId}`);
    if (o.variantId !== undefined && !p.variants[o.variantId])
      problems.push(`object ${o.id}: unknown variant ${o.variantId}`);
    if (o.variantId !== undefined && o.roomId === undefined)
      problems.push(`object ${o.id}: has a variant but no room`);
    const ov = o.variantId !== undefined ? p.variants[o.variantId] : undefined;
    if (ov && o.roomId !== undefined && ov.roomId !== o.roomId)
      problems.push(`object ${o.id}: variant ${ov.id} belongs to room ${ov.roomId}`);
    for (const pid of o.partIds) {
      const part = p.parts[pid];
      if (!part) problems.push(`object ${o.id}: unknown part ${pid}`);
      else if (part.objectId !== o.id) problems.push(`part ${pid}: belongs to ${part.objectId}`);
    }
    for (const cid of o.childObjectIds ?? []) {
      if (!p.objects[cid]) problems.push(`object ${o.id}: unknown child ${cid}`);
    }
  }
  for (const l of Object.values(p.lights)) {
    if (!LIGHT_KINDS.includes(l.kind))
      problems.push(`light ${l.id}: unknown kind ${String(l.kind)}`);
    if (l.roomId !== undefined && !p.rooms[l.roomId])
      problems.push(`light ${l.id}: unknown room ${l.roomId}`);
    if (l.variantId !== undefined && !p.variants[l.variantId])
      problems.push(`light ${l.id}: unknown variant ${l.variantId}`);
    if (l.variantId !== undefined && l.roomId === undefined)
      problems.push(`light ${l.id}: has a variant but no room`);
    const lv = l.variantId !== undefined ? p.variants[l.variantId] : undefined;
    if (lv && l.roomId !== undefined && lv.roomId !== l.roomId)
      problems.push(`light ${l.id}: variant ${lv.id} belongs to room ${lv.roomId}`);
  }
  for (const part of Object.values(p.parts)) {
    if (!p.objects[part.objectId])
      problems.push(`part ${part.id}: unknown object ${part.objectId}`);
  }
  return problems;
}
