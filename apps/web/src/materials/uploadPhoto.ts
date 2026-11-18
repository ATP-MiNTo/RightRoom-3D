import { putAssets } from '../persistence/assets';
import { getDb } from '../persistence/db';
import { guarded } from '../persistence/storage';
import { PhotoError, preparePhoto } from './photoImport';

export type UploadResult =
  { ok: true; originalAssetId: string; name: string } | { ok: false; error: string };

/** A file name without its extension, as the suggested material name. */
const nameOf = (file: File): string => file.name.replace(/\.[^.]+$/, '').trim() || 'New material';

/**
 * Decodes, downsizes and stores an uploaded photo as the material's original (content addressed,
 * so the same photo is stored once). Resolves to the asset id to calibrate, or a message that
 * can be shown to the person.
 */
export async function uploadPhoto(file: File): Promise<UploadResult> {
  try {
    const photo = await preparePhoto(file);
    const hashes = await guarded('Could not store the photo', () =>
      putAssets(getDb(), [{ data: photo.bytes, mime: photo.mime }]),
    );
    if (!hashes)
      return {
        ok: false,
        error: 'The photo could not be stored. Free some browser storage and try again.',
      };
    return { ok: true, originalAssetId: hashes[0]!, name: nameOf(file) };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof PhotoError ? e.message : `“${file.name}” could not be opened as a photo.`,
    };
  }
}
