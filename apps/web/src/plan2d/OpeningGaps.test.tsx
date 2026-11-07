import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { addOpening, drawWall } from '../store/actions';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { OpeningGaps } from './OpeningGaps';

let id = '';
beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.getState().clearSelection();
  useDragStore.getState().clear();
  drawWall({ x: 0, y: 0 }, { x: 6000, y: 0 }, 100);
  drawWall({ x: 6000, y: 0 }, { x: 6000, y: 3000 }, 100);
  drawWall({ x: 6000, y: 3000 }, { x: 0, y: 3000 }, 100);
  drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
  const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
  id = addOpening(wallId, 3000, 'swingDoor', 'left')!;
});

const draw = () =>
  render(
    <svg>
      <OpeningGaps id={id} />
    </svg>,
  );

describe('OpeningGaps', () => {
  it('draws nothing while the opening is not selected', () => {
    draw();
    expect(screen.queryByTestId('opening-gap-label-start')).toBeNull();
  });

  it('draws both gap labels, witness lines and dimension lines when selected', () => {
    useUiStore.getState().select('opening', [id]);
    const { container } = draw();
    expect(screen.getByTestId('opening-gap-label-start')).toHaveTextContent('250 cm');
    expect(screen.getByTestId('opening-gap-label-end')).toHaveTextContent('250 cm');
    expect(container.querySelectorAll('.gap-witness')).toHaveLength(4);
    expect(container.querySelectorAll('.gap-dimension')).toHaveLength(2);
    expect(container.querySelectorAll('line.measure-line')).toHaveLength(6);
    expect(container.querySelectorAll('text.dim-label')).toHaveLength(2);
  });

  it('follows the drag preview offset', () => {
    useUiStore.getState().select('opening', [id]);
    draw();
    act(() => useDragStore.getState().setOpeningOffset(id, 1050));
    expect(screen.getByTestId('opening-gap-label-start')).toHaveTextContent('100 cm');
    expect(screen.getByTestId('opening-gap-label-end')).toHaveTextContent('400 cm');
  });

  it('is drawn for a dragged opening even when it is not selected', () => {
    draw();
    act(() => useDragStore.getState().setOpeningOffset(id, 1050));
    expect(screen.getByTestId('opening-gap-label-start')).toBeInTheDocument();
  });
});
