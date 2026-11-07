import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';
import { createProject, listProjects, setLastProject } from '../persistence/projects';
import { useProjectStore } from '../store/projectStore';
import { bootstrap, flushSave } from './bootstrap';
import { ProjectsDialog } from './ProjectsDialog';

let db: RoomPlannerDb;
let n = 0;

beforeEach(async () => {
  db = new RoomPlannerDb(`dialog-${n++}`);
  setDbForTests(db);
  const home = await createProject(db, 'Home');
  await setLastProject(db, home.id);
  useProjectStore.setState(useProjectStore.getInitialState(), true);
  await bootstrap();
});
afterEach(async () => {
  vi.restoreAllMocks();
  setDbForTests(null);
  db.close();
  await db.delete();
});

describe('ProjectsDialog rename', () => {
  it('renames the open project in memory so autosave keeps the new name', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('Flat');
    render(<ProjectsDialog onClose={() => undefined} />);
    const row = await screen.findByTestId('project-Home');
    fireEvent.click(row.querySelectorAll('button')[1]!);

    await waitFor(() => expect(useProjectStore.getState().project.name).toBe('Flat'));
    await flushSave();
    expect((await db.projects.toArray()).map((p) => p.name)).toEqual(['Flat']);
    expect(useProjectStore.getState().history.entries.at(-1)?.label).toMatch(/rename/i);
    expect(await screen.findByTestId('project-Flat')).toBeInTheDocument();
  });

  it('renames a project that is not open directly in storage', async () => {
    const other = await createProject(db, 'Cabin');
    vi.spyOn(window, 'prompt').mockReturnValue('Lodge');
    render(<ProjectsDialog onClose={() => undefined} />);
    const row = await screen.findByTestId('project-Cabin');
    fireEvent.click(row.querySelectorAll('button')[1]!);
    expect(await screen.findByTestId('project-Lodge')).toBeInTheDocument();
    expect((await listProjects(db)).find((p) => p.id === other.id)?.name).toBe('Lodge');
    expect(useProjectStore.getState().project.name).toBe('Home');
  });
});
