import { NewerSchemaError, ROOMPLAN_LIMITS, RoomplanError, type Id } from '@rp/schema';
import { getDb } from '../persistence/db';
import { loadMaterials } from '../store/materialStore';
import { useUiStore } from '../store/uiStore';
import { downloadsNote } from '../update/downloads-note';
import { flushSave, switchProject } from './bootstrap';

/** The roomplan module, and fflate with it, is loaded only when a file is exported or imported. */
const roomplan = () => import('../persistence/roomplan');

const say = (message: string) => useUiStore.getState().setMessage(message);

const reason = (e: unknown): string =>
  e instanceof RoomplanError || e instanceof NewerSchemaError
    ? e.message
    : `Something went wrong (${e instanceof Error ? e.message : String(e)}).`;

/** Hands the bytes to the browser as a file download. */
export function downloadFile(fileName: string, bytes: Uint8Array, type: string): void {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  // the download has started from the URL; give the browser a moment before releasing it
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Saves pending edits, then downloads the stored project as `<name>.roomplan`. */
export async function exportProject(id: Id, name: string): Promise<boolean> {
  say(`Exporting “${name}”…`);
  try {
    await flushSave();
    const { exportProjectFile } = await roomplan();
    const file = await exportProjectFile(getDb(), id);
    downloadFile(file.fileName, file.bytes, 'application/zip');
    // the export time is stored: the backup reminder and the Projects dialog read it again
    useUiStore.getState().bumpBackupCheck();
    say(`Exported “${name}” as ${file.fileName}. Its history is not included.${downloadsNote()}`);
    return true;
  } catch (e) {
    say(`Could not export “${name}”: ${reason(e)}`);
    return false;
  }
}

/**
 * Imports a `.roomplan` file and opens the project. Nothing is written when the file is refused.
 * The materials store is re-read; the library store is refreshed by opening the project.
 */
export async function importProjectFile(file: File): Promise<boolean> {
  say(`Importing ${file.name}…`);
  try {
    if (file.size > ROOMPLAN_LIMITS.maxFileBytes) {
      throw new RoomplanError(
        `The file is larger than ${Math.round(ROOMPLAN_LIMITS.maxFileBytes / 1024 ** 2)} MB.`,
      );
    }
    const { importRoomplan } = await roomplan();
    const result = await importRoomplan(getDb(), new Uint8Array(await file.arrayBuffer()));
    await loadMaterials();
    if (!(await switchProject(result.projectId))) return false;
    const notes = [`Imported “${result.name}”. It starts with an empty history.`];
    if (result.projectIdChanged)
      notes.push('A project with the same id was already here, so it was added as a new project.');
    const copies = result.renamedItems + result.renamedMaterials;
    if (copies)
      notes.push(
        `${copies} library item(s) or material(s) differed from the ones stored here and were added as copies.`,
      );
    say(notes.join(' '));
    return true;
  } catch (e) {
    say(`Could not import ${file.name}: ${reason(e)}`);
    return false;
  }
}
