import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '@rp/schema';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from './actions';
import { addLight, setLightLumens } from '../lights/actions';
import { dayHeading, formatHistoryRow, formatTime, liveNamesOf } from './historyFormat';
import { useProjectStore } from './projectStore';

const entry = (over: Partial<HistoryEntry>): HistoryEntry => ({
  projectId: 'p',
  seq: 1,
  at: '2026-11-08T10:00:00.000Z',
  label: 'Edit',
  targetKind: 'object',
  targetId: 'o1',
  targetName: 'Sofa',
  field: null,
  before: null,
  after: null,
  patches: [],
  inverse: [],
  ...over,
});

const live = { o1: 'Sofa' };

describe('formatHistoryRow', () => {
  it('shows a length change in the PRD format', () => {
    const e = entry({ field: 'width', before: 1800, after: 2000, label: 'Resize object' });
    expect(formatHistoryRow(e, live).text).toBe('Sofa · Width (180 cm → 200 cm)');
    expect(formatHistoryRow(e, live).title).toContain('Resize object');
  });

  it('names a centre-line length as such, whatever the device shows now', () => {
    const e = entry({
      targetKind: 'wall',
      targetId: 'w1',
      field: 'length',
      lengthMode: 'centre',
      before: 4100,
      after: 4500,
    });
    expect(formatHistoryRow(e, { w1: 'Wall (Kitchen)' }).text).toBe(
      'Wall (Kitchen) · Length (centre line) (410 cm → 450 cm)',
    );
    expect(formatHistoryRow({ ...e, lengthMode: undefined }, { w1: 'Wall (Kitchen)' }).text).toBe(
      'Wall (Kitchen) · Length (410 cm → 450 cm)',
    );
  });

  it('shows angles with a degree sign', () => {
    const e = entry({ field: 'rotation.x', before: 0, after: 12.5 });
    expect(formatHistoryRow(e, live).text).toBe('Sofa · Tilt (0° → 12.5°)');
  });

  it('shows enums in words and booleans as On and Off', () => {
    const o = entry({ targetKind: 'opening', targetId: 'op', field: 'swing' });
    expect(formatHistoryRow({ ...o, before: 'in', after: 'out' }, { op: 'Swing door' }).text).toBe(
      'Swing door · Swing (Inward → Outward)',
    );
    const l = entry({ field: 'locked', before: false, after: true });
    expect(formatHistoryRow(l, live).text).toBe('Sofa · Locked (Off → On)');
  });

  it('shows an opening opacity as a percent', () => {
    const o = entry({ targetKind: 'opening', targetId: 'op', field: 'opacity' });
    expect(formatHistoryRow({ ...o, before: 0, after: 40 }, { op: 'Fixed window' }).text).toBe(
      'Fixed window · Opacity (0% → 40%)',
    );
  });

  it('quotes names', () => {
    const e = entry({ field: 'name', before: 'Sofa', after: 'Grey sofa' });
    expect(formatHistoryRow(e, { o1: 'Grey sofa' }).text).toBe(
      'Grey sofa · Name ("Sofa" → "Grey sofa")',
    );
  });

  it('shows moves as a distance', () => {
    const e = entry({
      field: 'position',
      before: { x: 100, y: 0, z: 100 },
      after: { x: 100, y: 0, z: 400 },
    });
    expect(formatHistoryRow(e, live).text).toBe('Sofa · moved 30 cm');
    const w = entry({
      targetKind: 'wall',
      targetId: 'w',
      targetName: 'Wall',
      field: 'position',
      before: { x: 0, y: 0 },
      after: { x: 0, y: 500 },
    });
    expect(formatHistoryRow(w, { w: 'Wall' }).text).toBe('Wall · moved 50 cm');
  });

  it('shows added and deleted targets', () => {
    const added = entry({ after: { id: 'o1', name: 'Sofa' } });
    expect(formatHistoryRow(added, live).text).toBe('Sofa · Added');
    const gone = entry({ before: { id: 'o1', name: 'Sofa' } });
    expect(formatHistoryRow(gone, {}).text).toBe('Sofa · Deleted');
  });

  it('follows a rename and keeps the old name in the title', () => {
    const e = entry({ field: 'width', before: 1800, after: 2000 });
    const row = formatHistoryRow(e, { o1: 'Grey sofa' });
    expect(row.text).toBe('Grey sofa · Width (180 cm → 200 cm)');
    expect(row.title).toContain('Sofa');
  });

  it('uses the recorded name once the target is gone', () => {
    const e = entry({ field: 'width', before: 1800, after: 2000 });
    expect(formatHistoryRow(e, {}).text).toBe('Sofa · Width (180 cm → 200 cm)');
  });

  it('keeps the recorded name when the target has no live name', () => {
    const e = entry({ targetKind: 'wall', targetId: 'w', targetName: 'Wall (Kitchen)' });
    const w = { ...e, field: 'thickness', before: 100, after: 120 };
    expect(formatHistoryRow(w, { w: null }).text).toBe(
      'Wall (Kitchen) · Thickness (10 cm → 12 cm)',
    );
  });

  it('falls back to the label', () => {
    expect(formatHistoryRow(entry({ label: 'Draw wall', targetName: undefined }), {}).text).toBe(
      'Draw wall',
    );
    const noName = entry({ targetName: undefined, field: 'width', before: 1, after: 2 });
    expect(formatHistoryRow(noName, {}).text).toBe('Edit');
    const unknownField = entry({ field: 'mystery', before: 1, after: 2 });
    expect(formatHistoryRow(unknownField, live).text).toBe('Edit');
    const missing = entry({ field: 'width', before: null, after: 2000 });
    expect(formatHistoryRow(missing, live).text).toBe('Edit');
  });

  it('never prints JSON or ids', () => {
    const odd = [
      entry({ field: 'width', before: { a: 1 }, after: [1, 2] }),
      entry({ field: 'name', before: { a: 1 }, after: 'x' }),
      entry({ field: 'position', before: { a: 1 }, after: { b: 2 } }),
      entry({ before: { id: 'o1', deep: { x: 1 } } }),
      entry({ field: 'swing', before: 'in', after: { x: 1 } }),
    ];
    for (const e of odd) {
      const { text, title } = formatHistoryRow(e, live);
      expect(text + title).not.toMatch(/[{}[\]]|o1|"a"/);
    }
  });
});

describe('time and day headings', () => {
  const at = new Date(2026, 10, 8, 9, 5).toISOString();
  it('formats the local time as HH:MM', () => {
    expect(formatTime(at)).toMatch(/^0?9[:.]05/);
  });

  it('names today, yesterday, and other days', () => {
    const now = new Date(2026, 10, 8, 18, 0);
    expect(dayHeading(at, now)).toBe('Today');
    expect(dayHeading(new Date(2026, 10, 7, 23, 59).toISOString(), now)).toBe('Yesterday');
    const older = dayHeading(new Date(2026, 9, 2, 12, 0).toISOString(), now);
    expect(older).not.toMatch(/Today|Yesterday/);
    expect(older).toMatch(/2/);
  });
});

describe('light rows', () => {
  const lamp = (over: Partial<HistoryEntry>) =>
    entry({ targetKind: 'light', targetId: 'l1', targetName: 'Pendant', ...over });
  const names = { l1: 'Pendant' };

  it('words power, colour, temperature and brightness', () => {
    expect(formatHistoryRow(lamp({ field: 'on', before: true, after: false }), names).text).toBe(
      'Pendant · Power (On → Off)',
    );
    expect(formatHistoryRow(lamp({ field: 'kelvin', before: 2700, after: 4100 }), names).text).toBe(
      'Pendant · Temperature (2700 K → 4100 K)',
    );
    expect(formatHistoryRow(lamp({ field: 'lumens', before: 800, after: 1200 }), names).text).toBe(
      'Pendant · Brightness (800 lm → 1200 lm)',
    );
    expect(formatHistoryRow(lamp({ field: 'tilt', before: 0, after: 35 }), names).text).toBe(
      'Pendant · Tilt (0° → 35°)',
    );
    expect(
      formatHistoryRow(lamp({ field: 'length', before: 1000, after: 2500 }), names).text,
    ).toMatch(/^Pendant · Length \(.+ → .+\)$/);
    expect(
      formatHistoryRow(lamp({ field: 'preset', before: 'warm', after: 'moon' }), names).text,
    ).toMatch(/^Pendant · Colour \(.+ → .+\)$/);
  });

  it('names lamps live by kind and leaves deleted ones out', () => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
    drawWall({ x: 4000, y: 3000 }, { x: 0, y: 3000 }, 100);
    drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
    const id = addLight('pendant', 1000, 1000)!;
    setLightLumens(id, 400);
    const s = useProjectStore.getState();
    const rows = s.history.entries;
    const live2 = liveNamesOf([...rows, lamp({ targetId: 'gone' })], s.project, s.derived);
    expect(live2[id]).toBe('Pendant lamp');
    expect('gone' in live2).toBe(false);
  });
});
