import { describe, expect, it } from 'vitest';
import { checkIntegrity, parseHistoryEntry, parseProject } from '@rp/schema';
import { allDirty, computeDirty } from '../store/dirty';
import { derive, emptyDerived } from '../store/derived';
import { useProjectStore } from '../store/projectStore';
import { referenceProject } from './referenceProject';

/**
 * Unit-level timings of the open and edit paths on the reference project. Skipped in the normal
 * run; `pnpm perf:profile` (scripts/perf-profile.mjs) runs it with RP_PERF=1 and prints a table.
 * It asserts nothing about time, only that the paths ran.
 */
const enabled = process.env.RP_PERF === '1';

function time(label: string, runs: number, fn: () => unknown): number {
  fn(); // warm up
  const xs: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    fn();
    xs.push(performance.now() - t);
  }
  xs.sort((a, b) => a - b);
  const median = xs[Math.floor(xs.length / 2)]!;
  console.log(
    `[perf] ${label.padEnd(44)} median ${median.toFixed(2).padStart(8)} ms  (${runs} runs)`,
  );
  return median;
}

describe.skipIf(!enabled)('performance profile (reference project)', () => {
  const ref = referenceProject();
  const raw = JSON.parse(JSON.stringify(ref)) as { project: unknown; entries: unknown[] };

  it('open path: parse and derive', () => {
    time('parseProject', 10, () => parseProject(raw.project));
    time('parseHistoryEntry x 5000', 5, () => raw.entries.map((e) => parseHistoryEntry(e)));
    time('derive (all dirty, load)', 10, () => derive(ref.project, emptyDerived(), allDirty()));
    time('loadProject (store)', 10, () =>
      useProjectStore.getState().loadProject(ref.project, ref.entries, ref.cursor),
    );
    time('checkIntegrity', 10, () => checkIntegrity(ref.project));
  });

  it('edit path: commits on a 5000-entry history', () => {
    const s = useProjectStore.getState();
    s.loadProject(ref.project, ref.entries, ref.cursor);
    let t = 100;
    time('commit: wall thickness (level dirty)', 20, () => {
      t = t === 100 ? 120 : 100;
      useProjectStore
        .getState()
        .commit('Wall thickness', (d) => void (d.walls['ref-wv-2-0']!.thickness = t), {
          structural: true,
        });
    });
    let x = 0;
    time('commit: object move (no geometry)', 20, () => {
      x += 10;
      useProjectStore
        .getState()
        .commit('Move', (d) => void (d.objects['ref-obj-0']!.position.x += 10));
    });
    expect(x).toBeGreaterThan(0);
    const before = useProjectStore.getState().project;
    const next = useProjectStore.getState().project;
    const derived = useProjectStore.getState().derived;
    time('derive: level dirty, one wall', 20, () => {
      const d = computeDirty(before, next, [
        { op: 'replace', path: ['walls', 'ref-wv-2-0', 'thickness'], value: 100 },
      ]);
      derive(next, derived, d);
    });
    time('derive: object only (nothing dirty)', 20, () => {
      const d = computeDirty(before, next, [
        { op: 'replace', path: ['objects', 'ref-obj-0', 'position', 'x'], value: 0 },
      ]);
      derive(next, derived, d);
    });
    time('undo + redo', 20, () => {
      useProjectStore.getState().undo();
      useProjectStore.getState().redo();
    });
    const seq = useProjectStore.getState().history.cursor;
    time('revertEntry (checkIntegrity twice)', 5, () => {
      useProjectStore.getState().revertEntry(seq);
      useProjectStore.getState().undo();
    });
    const p = useProjectStore.getState().project;
    time('PlanView groupIds scan', 50, () =>
      Object.keys(p.objects)
        .filter((id) => p.objects[id]!.childObjectIds)
        .join(','),
    );
  });
});
