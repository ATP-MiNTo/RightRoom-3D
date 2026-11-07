import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaneGrid } from './PaneGrid';

const renders = vi.hoisted(() => ({ plan: 0 }));
vi.mock('../plan2d/PlanView', () => ({
  PlanView: () => {
    renders.plan += 1;
    return <div data-testid="plan-view" />;
  },
}));

import { PlanView } from '../plan2d/PlanView';

const size = { mainW: 1400, sideW: 500, sideH: 800, viewportH: 400 };
let fire: () => void = () => undefined;

beforeEach(() => {
  renders.plan = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        fire = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const box = (width: number, height: number) => ({ width, height }) as DOMRect;
    if (this.tagName === 'MAIN') return box(size.mainW, 900);
    if (this.classList.contains('side')) return box(size.sideW, size.sideH);
    if (this.classList.contains('viewport')) return box(size.sideW, size.viewportH);
    return box(0, 0);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PaneGrid', () => {
  it('updates the splitters on a window resize without re-rendering the panes', () => {
    render(<PaneGrid plan={<PlanView />} view={<div />} panel={<div />} />);
    const plan = screen.getByTestId('splitter-plan');
    const view = screen.getByTestId('splitter-viewport');
    expect(plan).toHaveAttribute('aria-valuenow', '500');
    expect(plan).toHaveAttribute('aria-valuemax', '1080');
    expect(view).toHaveAttribute('aria-valuenow', '400');
    const before = renders.plan;
    expect(before).toBeGreaterThan(0);

    for (const [mainW, sideW, sideH, viewportH] of [
      [1300, 450, 700, 350],
      [1200, 400, 650, 300],
      [1100, 380, 600, 260],
    ] as const) {
      Object.assign(size, { mainW, sideW, sideH, viewportH });
      act(() => fire());
      expect(plan).toHaveAttribute('aria-valuenow', String(sideW));
      expect(plan).toHaveAttribute('aria-valuemax', String(mainW - 320));
      expect(view).toHaveAttribute('aria-valuenow', String(viewportH));
    }
    expect(renders.plan).toBe(before);
  });
});
