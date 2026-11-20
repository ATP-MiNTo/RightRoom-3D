import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, type Id } from '@rp/schema';
import { formatLength } from '@rp/units';
import { layoutPage } from '../export/paper';
import { preparePlanExport } from '../export/planExport';
import { addLight } from '../lights/actions';
import { addPreset, updateObject } from '../objects/actions';
import { addOpening, drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { addVariant } from '../store/variants';
import {
  buildPlanSvg,
  exportedObjects,
  insidePolygon,
  openingDimensions,
  planBounds,
  roomLabelPoint,
  wallDimensions,
} from './exportPlan';

const store = () => useProjectStore.getState();

/** Two rooms side by side sharing the middle wall, plus one free wall. Centre lines 4000 and 3000 by 3000. */
function drawPlan() {
  const pts: [number, number, number, number][] = [
    [0, 0, 4000, 0],
    [4000, 0, 4000, 3000],
    [4000, 3000, 0, 3000],
    [0, 3000, 0, 0],
    [7000, 0, 7000, 3000],
    [4000, 0, 7000, 0],
    [7000, 3000, 4000, 3000],
    [0, 5000, 2000, 5000],
  ];
  for (const [ax, ay, bx, by] of pts) drawWall({ x: ax, y: ay }, { x: bx, y: by }, 100);
}

const wallAt = (y: number, x0: number, x1: number): Id => {
  const p = store().project;
  return Object.values(p.walls).find((w) => {
    const a = p.nodes[w.startNodeId]!.pos;
    const b = p.nodes[w.endNodeId]!.pos;
    return a.y === y && b.y === y && Math.min(a.x, b.x) === x0 && Math.max(a.x, b.x) === x1;
  })!.id;
};

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const labels = (doc: Document, prefix: string) =>
  [...doc.querySelectorAll(`[data-label^="${prefix}"]`)].map((e) => e.textContent);

const svgFor = (lengthMode: 'inner' | 'centre' = 'inner') => {
  const { project, derived } = store();
  return preparePlanExport(
    project,
    derived,
    { format: 'png', paper: 'A4', scale: 50, dpi: 150, ceilings: false, lamps: false, lengthMode },
    new Date(2026, 10, 20),
  )!;
};

beforeEach(() => store().loadProject(createEmptyProject('Flat 3')));

describe('plan export: what it draws', () => {
  it('has nothing to export for an empty project', () => {
    const { project, derived } = store();
    expect(planBounds(project, derived, { lamps: false })).toBeNull();
    expect(svgFor()).toBeNull();
  });

  it('bounds the wall footprints, objects and ceilings, plus the padding', () => {
    drawPlan();
    const { project, derived } = store();
    // the outer wall faces are 50 mm outside the centre lines
    expect(planBounds(project, derived, { lamps: false })).toEqual({
      minX: -50,
      minY: -50,
      maxX: 7050,
      maxY: 5050,
    });
    expect(planBounds(project, derived, { lamps: false }, 100)).toEqual({
      minX: -150,
      minY: -150,
      maxX: 7150,
      maxY: 5150,
    });
    // an exported object outside the walls grows the box; an unticked one does not
    const id = addPreset('box', 2000, 1500)!;
    updateObject(id, { position: { x: 9000, y: 0, z: 1500 } });
    const wide = planBounds(store().project, store().derived, { lamps: false })!;
    expect(wide.maxX).toBeGreaterThan(9000);
    updateObject(id, { includeInPlanExport: false });
    expect(planBounds(store().project, store().derived, { lamps: false })!.maxX).toBe(7050);
    // a lamp counts only when lamps are drawn
    addLight('ceiling', 9500, 1000);
    expect(planBounds(store().project, store().derived, { lamps: false })!.maxX).toBe(7050);
    expect(planBounds(store().project, store().derived, { lamps: true })!.maxX).toBeGreaterThan(
      9500,
    );
  });

  it('labels every room face in room-side mode and every free wall at its centre line', () => {
    drawPlan();
    const { project, derived } = store();
    const dims = wallDimensions(project, derived, 'inner');
    const lengths = dims.map((d) => d.length).sort((a, b) => a - b);
    // 3900 x 2900 and 2900 x 2900 rooms, and the free 2000 mm wall
    expect(lengths).toEqual([2000, 2900, 2900, 2900, 2900, 2900, 2900, 3900, 3900]);
    expect(new Set(Object.keys(project.walls))).toEqual(new Set(dims.map((d) => d.wallId)));
    // each room-side label moves into its own room
    for (const d of dims.filter((x) => x.roomId)) {
      const mid = {
        x: (d.from.x + d.to.x) / 2 + d.normal.x * 10,
        y: (d.from.y + d.to.y) / 2 + d.normal.y * 10,
      };
      expect(insidePolygon(mid, derived.rooms[d.roomId!]!.inner)).toBe(true);
    }
  });

  it('labels every wall exactly once in centre-line mode, the shared wall too', () => {
    drawPlan();
    const { project, derived } = store();
    const dims = wallDimensions(project, derived, 'centre');
    expect(dims.map((d) => d.wallId).sort()).toEqual(Object.keys(project.walls).sort());
    expect(dims.every((d) => d.roomId === null)).toBe(true);
    expect(dims.map((d) => d.length).sort((a, b) => a - b)).toEqual([
      2000, 3000, 3000, 3000, 3000, 3000, 4000, 4000,
    ]);
  });

  it('draws only ticked, visible objects of the active design', () => {
    drawPlan();
    const kept = addPreset('box', 1000, 1000)!;
    const unticked = addPreset('cylinder', 2500, 1500)!;
    updateObject(unticked, { includeInPlanExport: false });
    const hidden = addPreset('box', 3000, 2000)!;
    updateObject(hidden, { hidden: true });
    const roomId = store().project.objects[kept]!.roomId!;
    const before = addPreset('box', 1500, 2000)!;
    addVariant(roomId); // a new, empty design becomes active: `kept` and `before` leave the plan
    const other = addPreset('box', 1200, 1200)!;
    const ids = exportedObjects(store().project).map((o) => o.id);
    expect(ids).toEqual([other]);
    expect(ids).not.toContain(before);
    expect(ids).not.toContain(unticked);
    expect(ids).not.toContain(hidden);

    const doc = parse(svgFor().svg);
    expect(doc.querySelector(`[data-object="${other}"]`)).not.toBeNull();
    for (const id of [kept, unticked, hidden, before])
      expect(doc.querySelector(`[data-object="${id}"]`)).toBeNull();
    expect(labels(doc, `object-${other}`)).toEqual([store().project.objects[other]!.name]);
  });

  it('writes walls, room names, lengths through formatLength, opening chains and the title block', () => {
    drawPlan();
    const door = addOpening(wallAt(0, 0, 4000), 1000, 'swingDoor', 'right')!;
    const { svg, layout } = svgFor();
    const doc = parse(svg);
    expect(doc.documentElement.getAttribute('viewBox')).toBe(`0 0 ${layout.pageW} ${layout.pageH}`);
    expect(doc.documentElement.getAttribute('width')).toBe('1754');
    expect(doc.documentElement.getAttribute('height')).toBe('1240');
    expect(doc.querySelectorAll('[data-wall]')).toHaveLength(
      Object.keys(store().project.walls).length,
    );
    expect(doc.querySelectorAll('[data-room]')).toHaveLength(2);
    expect(labels(doc, 'wall-')).toContain(formatLength(3900));
    expect(labels(doc, 'wall-')).toContain('390 cm');
    expect(labels(doc, 'wall-')).toContain(formatLength(2000));
    expect(doc.querySelector(`[data-opening="${door}"]`)).not.toBeNull();
    const o = store().project.openings[door]!;
    expect(labels(doc, `opening-${door}-width`)).toEqual([formatLength(o.width)]);
    expect(labels(doc, `opening-${door}-gap`)).toHaveLength(2);
    expect(doc.querySelector('[data-label="title"]')?.textContent).toBe('Flat 3');
    const strip = doc.querySelector('[data-part="title-strip"]')!.textContent;
    expect(strip).toContain('Scale 1:50');
    expect(strip).toContain('A4 landscape');
    expect(strip).toContain('2026-11-20');
    expect(strip).toContain('Lengths: room face');
    // the page is styled by attributes only
    expect(svg).not.toContain('class=');
    expect(svg).not.toContain('<style');
  });

  it('uses centre-line lengths when the plan does', () => {
    drawPlan();
    const doc = parse(svgFor('centre').svg);
    expect(labels(doc, 'wall-').sort()).toEqual(
      [2000, 3000, 3000, 3000, 3000, 3000, 4000, 4000].map(formatLength).sort(),
    );
    expect(doc.querySelector('[data-part="title-strip"]')!.textContent).toContain('centre line');
  });

  it('scales text with the drawing scale so it keeps its paper size', () => {
    drawPlan();
    const { project, derived } = store();
    const bounds = planBounds(project, derived, { lamps: false })!;
    const size = (scale: number) => {
      const doc = parse(
        buildPlanSvg(project, derived, {
          lengthMode: 'inner',
          ceilings: false,
          lamps: false,
          layout: layoutPage(bounds, 'A3', scale),
          date: 'today',
        }),
      );
      return Number(doc.querySelector('[data-label^="wall-"]')!.getAttribute('font-size'));
    };
    expect(size(100) / size(50)).toBeCloseTo(2);
  });

  it('draws ceilings and lamps only when asked, and escapes names', () => {
    drawPlan();
    store().commit('Rename', (d) => {
      d.name = 'Tom & Jerry <flat>';
    });
    const lamp = addLight('ceiling', 1000, 1000)!;
    const { project, derived } = store();
    const base = {
      lengthMode: 'inner' as const,
      layout: layoutPage(planBounds(project, derived, { lamps: true })!, 'A4', 'fit'),
      date: 'd',
    };
    const off = buildPlanSvg(project, derived, { ...base, ceilings: false, lamps: false });
    const on = buildPlanSvg(project, derived, { ...base, ceilings: true, lamps: true });
    expect(off).not.toContain(`data-light="${lamp}"`);
    expect(on).toContain(`data-light="${lamp}"`);
    expect(parse(on).querySelector('[data-label="title"]')!.textContent).toBe('Tom & Jerry <flat>');
    expect(off).toContain('Tom &amp; Jerry &lt;flat&gt;');
  });

  it('chains the gaps and width of each opening along its wall', () => {
    drawPlan();
    const id = addOpening(wallAt(0, 0, 4000), 1000, 'swingDoor', 'right')!;
    const o = store().project.openings[id]!;
    const [chain] = openingDimensions(store().project);
    expect(chain!.openingId).toBe(id);
    expect(chain!.spans.map((s) => s.kind)).toEqual(['gap', 'width', 'gap']);
    const [left, width, right] = chain!.spans;
    expect(width!.length).toBe(o.width);
    // the room-side length is the two gaps and the width
    expect(left!.length + width!.length + right!.length).toBe(3900);
  });

  it('warns and fits when the chosen scale does not fit the paper', () => {
    drawWall({ x: 0, y: 0 }, { x: 30_000, y: 0 }, 100);
    const { project, derived } = store();
    const p = preparePlanExport(
      project,
      derived,
      {
        format: 'pdf',
        paper: 'A4',
        scale: 20,
        dpi: 150,
        ceilings: false,
        lamps: false,
        lengthMode: 'inner',
      },
      new Date(),
    )!;
    expect(p.layout.fellBack).toBe(true);
    expect(p.notes[0]).toMatch(/does not fit A4 at 1:20, so it was scaled to fit at 1:\d+/);
    expect(p.fileName).toBe('Flat 3-plan.pdf');
  });

  it('moves a room name off an object that covers the room centre', () => {
    const room = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    expect(roomLabelPoint(room, [])).toEqual({ x: 2000, y: 1500 });
    const middle = { minX: 1500, minY: 1000, maxX: 2500, maxY: 2000 };
    expect(roomLabelPoint(room, [middle])).toEqual({ x: 2000, y: 750 });
    // nothing clear: the centre
    const all = { minX: -1, minY: -1, maxX: 4001, maxY: 3001 };
    expect(roomLabelPoint(room, [all])).toEqual({ x: 2000, y: 1500 });
  });
});
