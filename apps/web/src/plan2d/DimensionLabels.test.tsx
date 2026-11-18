import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { DimensionLabels } from './shapes';

/** Two rooms side by side, sharing the middle wall. Centre lines: 4000 x 3000 and 3000 x 3000. */
function drawTwoRooms() {
  const pts: [number, number, number, number][] = [
    [0, 0, 4000, 0],
    [4000, 0, 4000, 3000],
    [4000, 3000, 0, 3000],
    [0, 3000, 0, 0],
    [7000, 0, 7000, 3000],
    [4000, 0, 7000, 0],
    [7000, 3000, 4000, 3000],
  ];
  for (const [ax, ay, bx, by] of pts) drawWall({ x: ax, y: ay }, { x: bx, y: by }, 100);
}

function renderLabels() {
  const rooms = Object.keys(useProjectStore.getState().project.rooms);
  return render(
    <svg>
      {rooms.map((id) => (
        <DimensionLabels key={id} roomId={id} />
      ))}
    </svg>,
  );
}

const texts = () =>
  [...document.querySelectorAll('[data-testid^="dim-"]')].map((e) => e.textContent).sort();

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.getState().setLengthMode('inner');
});
afterEach(() => useUiStore.getState().setLengthMode('inner'));

describe('plan dimension labels', () => {
  it('shows the room-side length of every wall of a room', () => {
    drawTwoRooms();
    renderLabels();
    // 3900 x 2900 and 2900 x 2900 rooms; the shared wall is labelled once per room.
    expect(texts()).toEqual(
      ['290 cm', '290 cm', '290 cm', '290 cm', '290 cm', '290 cm', '390 cm', '390 cm'].sort(),
    );
  });

  it('shows centre-line lengths at the wall centre, once for a shared wall', () => {
    drawTwoRooms();
    useUiStore.getState().setLengthMode('centre');
    renderLabels();
    // Two outer horizontals of 400 and 300 cm each side, three verticals of 300 cm.
    expect(texts()).toEqual(
      ['300 cm', '300 cm', '300 cm', '300 cm', '300 cm', '400 cm', '400 cm'].sort(),
    );
    const sharedLabels = [...document.querySelectorAll('text')].filter((t) => {
      return t.getAttribute('x') === '4000' && t.getAttribute('y') === '1500';
    });
    expect(sharedLabels).toHaveLength(1);
    // A horizontal wall is labelled at its midpoint.
    expect(
      [...document.querySelectorAll('text')].some(
        (t) => t.getAttribute('x') === '2000' && t.getAttribute('y') === '0',
      ),
    ).toBe(true);
  });

  it('switches when the mode changes', () => {
    drawTwoRooms();
    const { rerender } = renderLabels();
    expect(screen.getAllByText('390 cm').length).toBeGreaterThan(0);
    useUiStore.getState().setLengthMode('centre');
    rerender(
      <svg>
        {Object.keys(useProjectStore.getState().project.rooms).map((id) => (
          <DimensionLabels key={id} roomId={id} />
        ))}
      </svg>,
    );
    expect(screen.queryByText('390 cm')).toBeNull();
    expect(screen.getAllByText('400 cm').length).toBeGreaterThan(0);
  });
});
