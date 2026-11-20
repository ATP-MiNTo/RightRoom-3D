import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { formatLength } from '@rp/units';
import { drawWall } from '../store/actions';
import { formatTime } from '../store/historyFormat';
import { addPreset, resizeObject, sizeOfObject, updateObject } from '../objects/actions';
import { useProjectStore } from '../store/projectStore';
import { HISTORY_ROWS } from './HistoryMenu';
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
const open = () => fireEvent.click(screen.getByTestId('history-menu'));

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
});

describe('History menu', () => {
  it('sits between Undo and Redo, labelled, with an aria-hidden icon', () => {
    renderBar();
    const button = screen.getByTestId('history-menu');
    expect(button).toHaveAccessibleName('History');
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    const group = screen.getByRole('group', { name: 'Project' });
    const ids = within(group)
      .getAllByRole('button')
      .map((b) => b.getAttribute('data-testid'));
    expect(ids.slice(1)).toEqual(['undo', 'history-menu', 'redo', 'history-log', 'export-menu']);
  });

  it('renders no rows while closed', () => {
    rename('one');
    renderBar();
    expect(screen.queryByTestId('history-row-1')).toBeNull();
  });

  it('lists rows newest first, then Start, and marks the current one', () => {
    rename('one');
    rename('two');
    rename('three');
    store().undo();
    renderBar();
    open();
    const rows = screen.getAllByTestId(/^history-row-/);
    expect(rows.map((r) => r.querySelector('.history-text')?.textContent ?? r.textContent)).toEqual(
      ['three', 'two', 'one', 'Start'],
    );
    expect(rows.map((r) => r.getAttribute('aria-current'))).toEqual([null, 'step', null, null]);
    expect(rows.map((r) => r.getAttribute('data-redo'))).toEqual([
      'true',
      'false',
      'false',
      'false',
    ]);
  });

  it('shows the change details, the time and a Today header, and Start has no time', () => {
    drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    const at = store().history.entries[0]!.at;
    renderBar();
    open();
    expect(screen.getByTestId('history-row-1')).toHaveTextContent('Wall');
    expect(screen.getByTestId('history-row-1').querySelector('time')).toHaveTextContent(
      formatTime(at),
    );
    expect(screen.getAllByTestId('history-day').map((d) => d.textContent)).toEqual(['Today']);
    expect(screen.getByTestId('history-row-0').querySelector('time')).toBeNull();
  });

  it('shows the PRD format, follows a rename and groups rows by day', () => {
    drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
    drawWall({ x: 4000, y: 3000 }, { x: 0, y: 3000 }, 100);
    drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
    const id = addPreset('cabinet', 1000, 1000)!;
    const size = sizeOfObject(store().project, id);
    resizeObject(id, { ...size, w: size.w + 200 });
    const { project, history } = store();
    const old = new Date(2020, 0, 5, 8, 30).toISOString();
    const entries = history.entries.map((e, i) => (i < 2 ? { ...e, at: old } : e));
    store().loadProject(project, entries, history.cursor);
    updateObject(id, { name: 'Pantry' });
    renderBar();
    open();
    const width = screen.getByTestId(`history-row-${history.cursor}`);
    expect(width).toHaveTextContent(
      `Pantry · Width (${formatLength(size.w)} → ${formatLength(size.w + 200)})`,
    );
    expect(width.getAttribute('title')).toContain('Resize object');
    const days = screen.getAllByTestId('history-day').map((d) => d.textContent);
    expect(days[0]).toBe('Today');
    expect(days).toHaveLength(2);
    expect(days[1]).toMatch(/2020/);
    // Never raw JSON
    for (const r of screen.getAllByTestId(/^history-row-/))
      expect(r.textContent).not.toMatch(/[{}]/);
  });

  it('jumps on a click and closes the menu', () => {
    rename('one');
    rename('two');
    rename('three');
    renderBar();
    open();
    fireEvent.click(screen.getByTestId('history-row-1'));
    expect(store().history.cursor).toBe(1);
    expect(store().project.name).toBe('one');
    expect(screen.getByTestId('history-menu')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('redo')).toBeEnabled();
  });

  it('follows new commits while open and lists at most the newest rows', () => {
    renderBar();
    open();
    expect(screen.getAllByTestId(/^history-row-/)).toHaveLength(1);
    act(() => {
      for (let i = 0; i < HISTORY_ROWS + 5; i++) rename(`n${i}`);
    });
    const rows = screen.getAllByTestId(/^history-row-/);
    expect(rows).toHaveLength(HISTORY_ROWS + 1);
    expect(rows[0]).toHaveTextContent(`n${HISTORY_ROWS + 4}`);
    expect(rows.at(-1)).toHaveTextContent('Start');
  });

  it('leaves out Start once the first entry was trimmed', () => {
    for (let i = 1; i <= 4; i++) rename(`n${i}`);
    const { project, history } = store();
    store().loadProject(project, history.entries.slice(2), 4);
    renderBar();
    open();
    expect(screen.queryByText('Start')).toBeNull();
    expect(screen.getAllByTestId(/^history-row-/)).toHaveLength(2);
  });
});
