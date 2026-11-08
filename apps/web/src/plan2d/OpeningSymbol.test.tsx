import { beforeEach, describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { createEmptyProject, type Opening, type OpeningKind } from '@rp/schema';
import { addOpening, drawWall, updateOpening } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { OpeningSymbol } from './shapes';

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  drawWall({ x: 0, y: 0 }, { x: 8000, y: 0 }, 100);
});

/** Draws one opening of a kind and returns its symbol's root group. */
function symbol(kind: OpeningKind, patch: Partial<Opening> = {}) {
  const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
  const id = addOpening(wallId, 4000, kind, 'left')!;
  if (Object.keys(patch).length) updateOpening(id, patch);
  const { container } = render(
    <svg>
      <OpeningSymbol id={id} />
    </svg>,
  );
  const g = container.querySelector('g.opening')!;
  const count = (sel: string) => g.querySelectorAll(sel).length;
  return { g, count, o: useProjectStore.getState().project.openings[id]! };
}

describe('OpeningSymbol', () => {
  it('draws a swing door as one leaf and one arc', () => {
    const { count, g } = symbol('swingDoor');
    expect(g).toHaveAttribute('data-opening-kind', 'swingDoor');
    expect(count('.door-leaf')).toBe(1);
    expect(count('.door-arc')).toBe(1);
    expect(count('.panel-line, .window-line')).toBe(0);
  });

  it('draws a double door as two leaves and two arcs hinged at both jambs', () => {
    const { count, g, o } = symbol('doubleDoor', { leafSplit: 75, activeLeaf: 'left' });
    expect(count('.door-leaf')).toBe(2);
    expect(count('.door-arc')).toBe(2);
    const [start, end] = ['start', 'end'].map((l) =>
      g.querySelector(`line.door-leaf[data-leaf="${l}"]`)!,
    );
    expect(Number(start!.getAttribute('x1'))).toBe(o.offset);
    expect(Number(end!.getAttribute('x1'))).toBe(o.offset + o.width);
    // the active leaf is the long one
    expect(Math.abs(Number(start!.getAttribute('y2')))).toBe(1200);
    expect(Math.abs(Number(end!.getAttribute('y2')))).toBe(400);
  });

  it('draws a casement window as window lines plus a leaf and arc', () => {
    const { count } = symbol('casementWindow', { hinge: 'right', swing: 'out' });
    expect(count('.window-line')).toBe(3);
    expect(count('.window-leaf')).toBe(1);
    expect(count('.window-arc')).toBe(1);
    expect(count('.door-leaf')).toBe(0);
  });

  it('draws a fixed window as three lines only', () => {
    const { count } = symbol('fixedWindow');
    expect(count('.window-line')).toBe(3);
    expect(count('.window-leaf, .window-arc, .door-leaf, .panel-line')).toBe(0);
  });

  it('draws one line per panel for a sliding door, in alternate lanes', () => {
    for (const n of [2, 3, 4] as const) {
      document.body.innerHTML = '';
      useProjectStore.getState().loadProject(createEmptyProject('Test'));
      drawWall({ x: 0, y: 0 }, { x: 8000, y: 0 }, 100);
      const { count, g } = symbol('slidingDoor', { panels: n });
      expect(count('.panel-line.door-panel')).toBe(n);
      const ys = [...g.querySelectorAll('.panel-line')].map((l) => l.getAttribute('y1'));
      expect(new Set(ys).size).toBe(2);
      expect(ys[0]).toBe(ys[2] ?? ys[0]);
      expect(count('.slide-arrow')).toBe(n);
    }
  });

  it('gives the fixed panel no arrow and a marker class', () => {
    const { count, g } = symbol('slidingDoor', { panels: 3, fixedPanel: 'left' });
    expect(count('.panel-fixed')).toBe(1);
    expect(count('.slide-arrow')).toBe(2);
    expect(g.querySelector('[data-panel="0"] .slide-arrow')).toBeNull();
    const arrows = [...g.querySelectorAll('.slide-arrow')].map((a) => a.getAttribute('data-dir'));
    expect(arrows).toEqual(['-1', '-1']);
  });

  it('draws a sliding window with window panel lines', () => {
    const { count } = symbol('slidingWindow', { panels: 2 });
    expect(count('.panel-line.window-panel')).toBe(2);
    expect(count('.panel-line.door-panel')).toBe(0);
  });

  it('gives every kind a different set of elements', () => {
    const kinds: OpeningKind[] = [
      'swingDoor',
      'doubleDoor',
      'slidingDoor',
      'fixedWindow',
      'casementWindow',
      'slidingWindow',
    ];
    const signatures = kinds.map((k) => {
      document.body.innerHTML = '';
      useProjectStore.getState().loadProject(createEmptyProject('Test'));
      drawWall({ x: 0, y: 0 }, { x: 8000, y: 0 }, 100);
      const { g } = symbol(k);
      return [...g.querySelectorAll('*')]
        .map((e) => e.getAttribute('class') ?? e.tagName)
        .join(' ');
    });
    expect(new Set(signatures).size).toBe(kinds.length);
  });
});
