import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';
import { createProject, lastExportAt, listProjects, setLastProject } from '../persistence/projects';
import { exportProjectFile } from '../persistence/roomplan';
import { resetStorageEstimateCache } from '../persistence/storageHealth';
import { createColorMaterial } from '@rp/schema';
import { useLibrary } from '../objects/library/libraryStore';
import { useMaterials } from '../store/materialStore';
import { useUiStore } from '../store/uiStore';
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

describe('ProjectsDialog export and import', () => {
  function mockDownload() {
    const blobs: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (b: Blob) => (blobs.push(b), 'blob:roomplan'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    return { blobs, click };
  }
  afterEach(() => {
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
    useUiStore.getState().setMessage('');
  });

  it('downloads a project as <name>.roomplan and records the export time', async () => {
    const { blobs, click } = mockDownload();
    render(<ProjectsDialog onClose={() => undefined} />);
    fireEvent.click(await screen.findByTestId('export-project-Home'));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe('Home.roomplan');
    expect(blobs[0]!.size).toBeGreaterThan(100);
    expect(await lastExportAt(db)).not.toBeNull();
    expect(await screen.findByTestId('message')).toHaveTextContent(/Exported “Home”/);
  });

  it('imports a file, opens the project and refreshes the library and materials', async () => {
    const other = await createProject(db, 'Cabin');
    const doc = (await db.projects.get(other.id))!.doc as Record<string, unknown>;
    await db.materials.put(createColorMaterial('m1', 'Blue', '#0000ff'));
    await db.projects.update(other.id, {
      doc: {
        ...doc,
        variants: {
          v: { id: 'v', roomId: 'r', name: 'A', floorMaterialId: 'm1', faceMaterials: {} },
        },
      },
    });
    const { bytes, fileName } = await exportProjectFile(db, other.id);
    // the file goes to a browser that has never seen the project or its material
    await db.projects.delete(other.id);
    await db.materials.clear();
    useMaterials.getState().set([]);

    const onClose = vi.fn();
    render(<ProjectsDialog onClose={onClose} />);
    const input = screen.getByTestId<HTMLInputElement>('import-project-file');
    const file = new File([bytes as Uint8Array<ArrayBuffer>], fileName);
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(useProjectStore.getState().project.id).toBe(other.id);
    expect(useProjectStore.getState().project.name).toBe('Cabin');
    expect(useProjectStore.getState().history.entries).toEqual([]);
    expect(useMaterials.getState().items.m1?.name).toBe('Blue');
    expect(useLibrary.getState().items).toEqual([]);
    expect(useUiStore.getState().message).toMatch(
      /Imported “Cabin”. It starts with an empty history/,
    );
  });

  it('shows why a file was refused and keeps the dialog open', async () => {
    const onClose = vi.fn();
    render(<ProjectsDialog onClose={onClose} />);
    const input = screen.getByTestId<HTMLInputElement>('import-project-file');
    fireEvent.change(input, { target: { files: [new File(['nope'], 'bad.roomplan')] } });
    expect(await screen.findByTestId('message')).toHaveTextContent(
      /Could not import bad.roomplan: This file is not a valid .roomplan zip/,
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(await db.projects.count()).toBe(1);
  });

  it('opens the file picker from the Import button', async () => {
    render(<ProjectsDialog onClose={() => undefined} />);
    const input = screen.getByTestId<HTMLInputElement>('import-project-file');
    const pick = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    fireEvent.click(screen.getByTestId('import-project'));
    expect(pick).toHaveBeenCalled();
    expect(input.accept).toContain('.roomplan');
  });
});

describe('ProjectsDialog storage section', () => {
  // jsdom has no navigator.storage; Dexie needs the real navigator, so add the property to it
  const withStorage = (usage: number, quota: number, persisted: boolean) =>
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: () => Promise.resolve({ usage, quota }),
        persisted: () => Promise.resolve(persisted),
      },
    });
  beforeEach(() => resetStorageEstimateCache());
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'storage');
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
    useUiStore.getState().setMessage('');
  });

  it('shows usage, a meter, persistence and no backup yet', async () => {
    withStorage(12.3 * 1024 ** 2, 4.2 * 1024 ** 3, true);
    render(<ProjectsDialog onClose={() => undefined} />);
    const usage = await screen.findByText('Using 12.3 MB of 4.2 GB (0.3%)');
    expect(usage).not.toHaveClass('storage-warn');
    expect(screen.getByRole('meter', { name: 'Storage used' })).toHaveAttribute(
      'aria-valuenow',
      '0.3',
    );
    expect(screen.getByTestId('storage-persisted')).toHaveTextContent(
      'Persistent storage granted.',
    );
    expect(await screen.findByText(/^No backup yet\./)).toBeInTheDocument();
  });

  it('warns at 80% with advice, and shows the backup date after an export', async () => {
    withStorage(80, 100, false);
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:x' });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    render(<ProjectsDialog onClose={() => undefined} />);
    const usage = await screen.findByText(/^Using 80 B of 100 B \(80%\)/);
    expect(usage).toHaveClass('storage-warn');
    expect(usage).toHaveTextContent(/export .roomplan backups, then delete projects and materials/);
    expect(screen.getByTestId('storage-persisted')).toHaveTextContent(/not granted/);
    expect(await screen.findByText(/^No backup yet\./)).toBeInTheDocument();
    fireEvent.click(await screen.findByTestId('export-project-Home'));
    expect(await screen.findByText(/^Last backup: /)).toHaveTextContent(
      new Date().toLocaleDateString(),
    );
  });

  it('says so when the browser does not report storage', async () => {
    render(<ProjectsDialog onClose={() => undefined} />);
    expect(
      await screen.findByText('This browser does not report its storage use.'),
    ).toBeInTheDocument();
  });
});
