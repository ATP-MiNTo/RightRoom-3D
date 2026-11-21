import { createEmptyProject } from '@rp/schema';
import { syncLinkedItems } from '../objects/actions';
import { useLibrary } from '../objects/library/libraryStore';
import { startAutosave } from '../persistence/autosave';
import { getDb } from '../persistence/db';
import { openProject } from '../persistence/load';
import { createProject, lastProjectId, setLastProject } from '../persistence/projects';
import { guarded } from '../persistence/storage';
import { loadMaterials } from '../store/materialStore';
import { useProjectStore } from '../store/projectStore';
import { cancelAllTools } from '../plan2d/PlanView';
import { useUiStore } from '../store/uiStore';
import { startVariantGuard } from '../store/variants';

let autosave: ReturnType<typeof startAutosave> | null = null;

export const flushSave = (): Promise<void> => autosave?.flush() ?? Promise.resolve();

/** Opens a stored project into the store and brings linked library copies up to date. */
export async function switchProject(id: string): Promise<boolean> {
  await flushSave();
  const opened = await guarded('Could not open that project', () => openProject(getDb(), id));
  if (!opened) return false;
  cancelAllTools();
  useUiStore.getState().clearSelection();
  // compare mode is per session and per project
  useUiStore.getState().setCompareMap({});
  useLibrary.getState().set(opened.library);
  useProjectStore.getState().loadProject(opened.project, opened.entries, opened.cursor);
  syncLinkedItems(opened.library);
  await guarded('Could not remember the open project', () => setLastProject(getDb(), id));
  return true;
}

let bootstrapDone = false;

/** True once bootstrap() has finished, whichever way it ended. Test hooks use it as a readiness signal. */
export const isBootstrapDone = (): boolean => bootstrapDone;

/** Restores the last project, or starts a new one; autosave runs for the life of the page. */
export async function bootstrap(): Promise<void> {
  bootstrapDone = false;
  try {
    const db = getDb();
    autosave?.stop();
    autosave = startAutosave(useProjectStore, db);
    startVariantGuard();
    await loadMaterials();
    const lastId = await guarded('Could not read saved projects', () => lastProjectId(db));
    if (lastId && (await switchProject(lastId))) return;
    const fresh =
      (await guarded('Could not create a project', () => createProject(db, 'My home'))) ??
      createEmptyProject('My home');
    useProjectStore.getState().loadProject(fresh);
    await flushSave();
  } finally {
    bootstrapDone = true;
  }
}
