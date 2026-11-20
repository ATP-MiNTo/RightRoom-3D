import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { formatLength } from '@rp/units';
import { drawWall } from '../store/actions';
import { addPreset, resizeObject, sizeOfObject, updateObject } from '../objects/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { HISTORY_PAGE } from './HistoryPanel';
import { Toolbar } from './Toolbar';

const store = () => useProjectStore.getState();
const rename = (name: string) => store().commit(name, (d) => void (d.name = name));
const renderBar = () =>
  render(
    <Toolbar
      onProjects={() => undefined}
      onLibrary={() => undefined}
      onMaterials={() => undefined}
    />,
  );
const openLog = async () => {
  fireEvent.click(screen.getByTestId('history-log'));
  return screen.findByTestId('history-log-panel');
};
function drawRoom() {
  drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
  drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
  drawWall({ x: 4000, y: 3000 }, { x: 0, y: 3000 }, 100);
  drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
}
const rowSeqs = () =>
  screen
    .getAllByTestId(/^history-log-row-/)
    .map((r) => Number(r.getAttribute('data-testid')!.slice('history-log-row-'.length)));

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
});

describe('History log panel', () => {
  it('opens and closes from the toolbar button, after Redo', async () => {
    renderBar();
    expect(screen.queryByTestId('history-log-panel')).toBeNull();
    const panel = await openLog();
    expect(panel).toHaveAccessibleName('History log');
    expect(screen.getByTestId('history-log')).toHaveAttribute('aria-pressed', 'true');
    expect(within(panel).getByText('No changes yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('history-log-close'));
    expect(screen.queryByTestId('history-log-panel')).toBeNull();
  });

  it('lists every entry newest first under day headers, then Start, marking the cursor', async () => {
    rename('one');
    rename('two');
    rename('three');
    store().undo();
    renderBar();
    await openLog();
    expect(rowSeqs()).toEqual([3, 2, 1, 0]);
    expect(screen.getAllByTestId('history-log-day').map((d) => d.textContent)).toEqual(['Today']);
    expect(screen.getByTestId('history-log-row-2')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('history-log-row-3')).toHaveAttribute('data-redo', 'true');
    // the redo row can be neither reverted nor restored; the current row cannot be restored
    expect(screen.getByTestId('history-revert-3')).toBeDisabled();
    expect(screen.getByTestId('history-restore-3')).toBeDisabled();
    expect(screen.getByTestId('history-restore-2')).toBeDisabled();
    expect(screen.getByTestId('history-restore-1')).toBeEnabled();
    expect(screen.getByTestId('history-restore-0')).toBeEnabled();
  });

  it('shows the row text, and a blocked revert names the later change', async () => {
    drawRoom();
    const id = addPreset('box', 1000, 1000)!;
    updateObject(id, { name: 'Sofa' }, 'Rename object');
    const size = sizeOfObject(store().project, id);
    resizeObject(id, { ...size, w: 1800 });
    resizeObject(id, { ...size, w: 2000 });
    renderBar();
    await openLog();
    const text = `Sofa · Width (${formatLength(1800)} → ${formatLength(2000)})`;
    expect(screen.getByTestId('history-log-row-8')).toHaveTextContent(text);
    expect(screen.getByTestId('history-revert-8')).toBeEnabled();
    const blocked = screen.getByTestId('history-revert-7');
    expect(blocked).toBeDisabled();
    expect(blocked.getAttribute('title')).toBe(`Blocked by a later change: ${text}`);
    expect(screen.getByTestId('history-blocked-7')).toHaveTextContent(`Blocked by: ${text}`);
    // the resizes write the parts, not the name; the add is blocked by the rename
    expect(screen.getByTestId('history-revert-6')).toBeEnabled();
    expect(screen.getByTestId('history-blocked-5')).toHaveTextContent(/Sofa · Name/);
  });

  it('reverts one entry and restores to a point, each as a new row', async () => {
    rename('one');
    drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    rename('two');
    renderBar();
    await openLog();
    // entry 1 is blocked by the later rename
    expect(screen.getByTestId('history-revert-1')).toBeDisabled();
    fireEvent.click(screen.getByTestId('history-revert-2'));
    expect(Object.keys(store().project.walls)).toHaveLength(0);
    expect(store().project.name).toBe('two');
    expect(rowSeqs()[0]).toBe(4);
    expect(
      screen.getByTestId('history-log-row-4').querySelector('.history-text')!.getAttribute('title'),
    ).toBe('Revert: Draw wall');
    fireEvent.click(screen.getByTestId('history-restore-1'));
    expect(store().project.name).toBe('one');
    expect(store().history).toMatchObject({ cursor: 5, lastSeq: 5 });
    expect(store().history.entries.at(-1)!.label).toBe('Restore to: one');
    fireEvent.click(screen.getByTestId('undo'));
    expect(store().project.name).toBe('two');
  });

  it('pages through a long log with Show older', async () => {
    for (let i = 0; i < HISTORY_PAGE + 5; i++) rename(`n${i}`);
    renderBar();
    await openLog();
    expect(rowSeqs()).toHaveLength(HISTORY_PAGE);
    expect(screen.queryByTestId('history-log-row-0')).toBeNull();
    fireEvent.click(screen.getByTestId('history-log-more'));
    expect(rowSeqs()).toHaveLength(HISTORY_PAGE + 6);
    expect(screen.queryByTestId('history-log-more')).toBeNull();
  });

  it('follows new commits while open', async () => {
    renderBar();
    await openLog();
    act(() => void rename('fresh'));
    expect(rowSeqs()).toEqual([1, 0]);
    expect(screen.getByTestId('history-log-row-1')).toHaveTextContent('fresh');
  });

  it('reports a revert the store refuses', async () => {
    drawRoom();
    addPreset('box', 1000, 1000);
    renderBar();
    await openLog();
    fireEvent.click(screen.getByTestId('history-revert-4'));
    expect(store().history.lastSeq).toBe(5);
    expect(useUiStore.getState().message).toMatch(/Could not revert/);
  });
});
