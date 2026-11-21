import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import Dexie from 'dexie';
import {
  CURRENT_SCHEMA_VERSION,
  LIBRARY_ENTRY,
  MANIFEST_ENTRY,
  NewerSchemaError,
  PROJECT_ENTRY,
  ROOMPLAN_FORMAT,
  ROOMPLAN_FORMAT_VERSION,
  ROOMPLAN_LIMITS,
  RoomplanError,
  SchemaValidationError,
  assetIdsOf,
  assetPath,
  createEntryGuard,
  isPrecompressed,
  libraryItemIdsOf,
  materialIdsOf,
  parseLibraryItem,
  parseMaterial,
  parseProject,
  parseRoomplanLibrary,
  parseRoomplanManifest,
  planImport,
  roomplanFileName,
  verifyAssets,
  type Id,
  type LibraryItem,
  type Material,
  type Project,
  type RoomplanLimits,
  type RoomplanManifest,
} from '@rp/schema';
import { cursorKey } from './autosave';
import type { AssetRow, RoomPlannerDb } from './db';
import { setLastExportAt } from './projects';

/**
 * `.roomplan` export and import. This module (and fflate with it) is loaded on demand by the
 * Projects dialog, so it stays out of the start-up bundle.
 */

/** Everything one export holds, read in one transaction. */
export interface RoomplanContents {
  manifest: RoomplanManifest;
  /** The project document exactly as stored. */
  project: unknown;
  projectName: string;
  library: { items: LibraryItem[]; materials: Material[] };
  assets: AssetRow[];
}

/**
 * Reads the project, the library items its copies name, the materials the project and those
 * items use, and every asset they all name, in one read transaction (one read per table).
 * Refuses when a named asset is missing, because the file could not be imported again.
 */
export async function collectExport(db: RoomPlannerDb, projectId: Id): Promise<RoomplanContents> {
  const read = await db.transaction(
    'r',
    db.projects,
    db.library,
    db.materials,
    db.assets,
    async () => {
      const row = await db.projects.get(projectId);
      if (!row) throw new RoomplanError('That project was not found.');
      const project = parseProject(row.doc);
      const items = (await db.library.bulkGet(libraryItemIdsOf(project)))
        .filter((i) => i !== undefined)
        .map((i) => parseLibraryItem(i));
      const materials = (await db.materials.bulkGet(materialIdsOf(project, items)))
        .filter((m) => m !== undefined)
        .map((m) => parseMaterial(m));
      const hashes = assetIdsOf(project, items, materials);
      const assets = await db.assets.bulkGet(hashes);
      return { row, project, items, materials, hashes, assets };
    },
  );
  const missing = read.hashes.filter((_h, i) => !read.assets[i]);
  if (missing.length) {
    throw new RoomplanError(
      `${missing.length} file(s) the project uses are missing from this browser's storage (${missing[0]}), so it cannot be exported.`,
    );
  }
  const assets = read.assets as AssetRow[];
  const doc = read.row.doc as { schemaVersion?: unknown };
  return {
    manifest: {
      format: ROOMPLAN_FORMAT,
      formatVersion: ROOMPLAN_FORMAT_VERSION,
      appVersion: __APP_VERSION__,
      schemaVersion:
        typeof doc.schemaVersion === 'number' ? doc.schemaVersion : CURRENT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      assets: assets.map((a) => ({
        path: assetPath(a.hash, a.mime),
        hash: a.hash,
        mime: a.mime,
        bytes: a.data.byteLength,
      })),
    },
    project: read.row.doc,
    projectName: read.project.name,
    library: { items: read.items, materials: read.materials },
    assets,
  };
}

const json = (value: unknown) => strToU8(JSON.stringify(value));

/**
 * Builds the zip. JSON is deflated; images and models that are compressed already are stored
 * as they are (level 0), which is much faster and barely larger. The asset buffers are passed
 * as views, not copied.
 */
export function buildRoomplanZip(contents: RoomplanContents): Uint8Array {
  const files: Zippable = {
    [MANIFEST_ENTRY]: json(contents.manifest),
    [PROJECT_ENTRY]: json(contents.project),
    [LIBRARY_ENTRY]: json(contents.library),
  };
  for (const a of contents.assets) {
    files[assetPath(a.hash, a.mime)] = [
      new Uint8Array(a.data),
      { level: isPrecompressed(a.mime) ? 0 : 6 },
    ];
  }
  return zipSync(files, { level: 6 });
}

export interface ExportedFile {
  fileName: string;
  bytes: Uint8Array;
}

/** Collects and zips a stored project, then records the export time for the backup reminder. */
export async function exportProjectFile(db: RoomPlannerDb, projectId: Id): Promise<ExportedFile> {
  const contents = await collectExport(db, projectId);
  const bytes = buildRoomplanZip(contents);
  await setLastExportAt(db, contents.manifest.exportedAt);
  return { fileName: roomplanFileName(contents.projectName), bytes };
}

/**
 * Unzips the entries the import reads, after the entry guard has checked every name and declared
 * size (no path traversal, a cap on entries and on unpacked bytes). A file that is not a zip, or
 * whose entries do not unpack to their declared size, is refused.
 */
export function readRoomplanZip(
  bytes: Uint8Array,
  limits: RoomplanLimits = ROOMPLAN_LIMITS,
): Map<string, Uint8Array> {
  if (bytes.byteLength > limits.maxFileBytes) {
    throw new RoomplanError(
      `The file is larger than ${Math.round(limits.maxFileBytes / 1024 ** 2)} MB.`,
    );
  }
  const guard = createEntryGuard(limits);
  const declared = new Map<string, number>();
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: (f) => {
        const read = guard(f);
        if (read) declared.set(f.name, f.originalSize);
        return read;
      },
    });
  } catch (e) {
    if (e instanceof RoomplanError) throw e;
    throw new RoomplanError('This file is not a valid .roomplan zip.');
  }
  const files = new Map<string, Uint8Array>();
  for (const [name, data] of Object.entries(entries)) {
    if (data.byteLength !== declared.get(name)) {
      throw new RoomplanError(`${name} in the file is damaged.`);
    }
    files.set(name, data);
  }
  return files;
}

function readJson(files: ReadonlyMap<string, Uint8Array>, name: string): unknown {
  const data = files.get(name);
  if (!data) throw new RoomplanError(`The file has no ${name}.`);
  try {
    return JSON.parse(strFromU8(data));
  } catch {
    throw new RoomplanError(`${name} in the file is not valid JSON.`);
  }
}

async function sha256(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The view's bytes as an ArrayBuffer, without a copy when the view covers its whole buffer. */
function ownBuffer(view: Uint8Array): ArrayBuffer {
  const whole = view.byteOffset === 0 && view.byteLength === view.buffer.byteLength;
  return (whole ? view.buffer : view.slice().buffer) as ArrayBuffer;
}

function readProject(files: ReadonlyMap<string, Uint8Array>): Project {
  const raw = readJson(files, PROJECT_ENTRY);
  try {
    return parseProject(raw);
  } catch (e) {
    if (e instanceof NewerSchemaError) throw e;
    const detail =
      e instanceof SchemaValidationError
        ? e.message.split('\n')[1]
        : e instanceof Error
          ? e.message
          : String(e);
    throw new RoomplanError(`project.json is not a valid project (${detail}).`);
  }
}

export interface ImportResult {
  projectId: Id;
  name: string;
  /** A stored project already had the file's project id, so the import got a fresh one. */
  projectIdChanged: boolean;
  /** Items and materials that clashed with different stored content and were imported as copies. */
  renamedItems: number;
  renamedMaterials: number;
}

/**
 * Validates a `.roomplan` file completely (zip, manifest, project with migrations, library,
 * every asset's SHA-256) and then writes it in one read-write transaction: nothing is written
 * when any check fails. History is not part of the file, so the project starts with none.
 */
export async function importRoomplan(
  db: RoomPlannerDb,
  bytes: Uint8Array,
  limits: RoomplanLimits = ROOMPLAN_LIMITS,
): Promise<ImportResult> {
  const files = readRoomplanZip(bytes, limits);
  const manifest = parseRoomplanManifest(readJson(files, MANIFEST_ENTRY));
  const project = readProject(files);
  const library = parseRoomplanLibrary(readJson(files, LIBRARY_ENTRY));
  const required = assetIdsOf(project, library.items, library.materials);
  const assets = await verifyAssets(manifest.assets, files, required, sha256);

  const hashes = assets.map((a) => a.hash);
  return db.transaction(
    'rw',
    [db.projects, db.library, db.materials, db.assets, db.history, db.meta],
    async () => {
      const [itemRows, materialRows, haveAssets, projectCount] = await Promise.all([
        db.library.bulkGet(library.items.map((i) => i.id)),
        db.materials.bulkGet(library.materials.map((m) => m.id)),
        db.assets.where(':id').anyOf(hashes).primaryKeys(),
        db.projects.where(':id').equals(project.id).count(),
      ]);
      const byId = <T extends { id: Id }>(rows: (T | undefined)[]) =>
        new Map(rows.filter((r) => r !== undefined).map((r) => [r.id, r as unknown]));
      const plan = planImport(
        { project, items: library.items, materials: library.materials },
        { items: byId(itemRows), materials: byId(materialRows), projectIdTaken: projectCount > 0 },
      );
      const have = new Set<string>(haveAssets);
      const newAssets = assets
        .filter((a) => !have.has(a.hash))
        .map((a) => ({
          hash: a.hash,
          mime: a.mime,
          bytes: a.data.byteLength,
          data: ownBuffer(a.data),
        }));
      const id = plan.project.id;
      await Promise.all([
        newAssets.length ? db.assets.bulkPut(newAssets) : undefined,
        plan.items.length ? db.library.bulkPut(plan.items) : undefined,
        plan.materials.length ? db.materials.bulkPut(plan.materials) : undefined,
        db.projects.put({
          id,
          name: plan.project.name,
          updatedAt: new Date().toISOString(),
          doc: plan.project,
        }),
        // the file carries no history: drop anything left under this id
        db.history
          .where('[projectId+seq]')
          .between([id, Dexie.minKey], [id, Dexie.maxKey])
          .delete(),
        db.meta.delete(cursorKey(id)),
      ]);
      return {
        projectId: id,
        name: plan.project.name,
        projectIdChanged: plan.projectIdChanged,
        renamedItems: Object.keys(plan.maps.libraryItems).length,
        renamedMaterials: Object.keys(plan.maps.materials).length,
      };
    },
  );
}
