import { produceWithPatches } from 'immer';
import { describe, expect, it } from 'vitest';
import {
  checkIntegrity,
  parseHistoryEntry,
  parseLibraryItem,
  parseMaterial,
  parseProject,
} from '@rp/schema';
import { useProjectStore } from '../store/projectStore';
import { reconcile } from '../store/reconcile';
import { referenceProject } from './referenceProject';

describe('reference project', () => {
  const ref = referenceProject();

  it('is the TECH_SPEC home size and valid per the schema', () => {
    const { project, entries, library, materials } = ref;
    expect(Object.keys(project.rooms)).toHaveLength(10);
    expect(Object.keys(project.objects)).toHaveLength(300);
    expect(entries).toHaveLength(5000);
    expect(Object.keys(project.ceilings)).toHaveLength(10);
    expect(Object.keys(project.openings).length).toBeGreaterThan(20);
    expect(Object.keys(project.lights).length).toBeGreaterThan(10);
    expect(parseProject(structuredClone(project))).toEqual(project);
    for (const e of entries) parseHistoryEntry(e);
    for (const l of library) parseLibraryItem(l);
    for (const m of materials) parseMaterial(m);
    expect(checkIntegrity(project)).toEqual([]);
    // most objects are copies of a few library items
    const copies = Object.values(project.objects).filter((o) => o.libraryItemId);
    expect(copies.length).toBeGreaterThan(150);
    expect(new Set(copies.map((o) => o.libraryItemId)).size).toBeLessThanOrEqual(4);
  });

  it('is what reconcile would keep: rooms, ids and ceilings unchanged', () => {
    const [, patches] = produceWithPatches(ref.project, (d) => reconcile(d));
    expect(patches).toEqual([]);
  });

  it('is deterministic for a seed', () => {
    expect(referenceProject()).toEqual(ref);
    expect(referenceProject({ seed: 2 }).project).not.toEqual(ref.project);
  });

  it('scales down for quick runs', () => {
    const small = referenceProject({ rooms: 3, objects: 12, history: 20 });
    expect(Object.keys(small.project.rooms)).toHaveLength(3);
    expect(Object.keys(small.project.objects)).toHaveLength(12);
    expect(checkIntegrity(small.project)).toEqual([]);
    const [, patches] = produceWithPatches(small.project, (d) => reconcile(d));
    expect(patches).toEqual([]);
  });

  it('has a history that ends in the stored document, so undo walks back through it', () => {
    const { project, entries, cursor } = ref;
    useProjectStore.getState().loadProject(project, entries, cursor);
    const last = entries[entries.length - 1]!;
    const id = last.targetId!;
    const x = project.objects[id]!.position.x;
    expect(useProjectStore.getState().undo()).toBe(true);
    expect(useProjectStore.getState().project.objects[id]!.position.x).toBe(x - 10);
    expect(useProjectStore.getState().jumpTo(0)).toBe(true);
    for (const o of Object.values(useProjectStore.getState().project.objects)) {
      const start = entries.find((e) => e.targetId === o.id)!.before;
      expect(o.position.x).toBe(start);
    }
    expect(useProjectStore.getState().jumpTo(cursor)).toBe(true);
    expect(useProjectStore.getState().project).toEqual(project);
  });
});
