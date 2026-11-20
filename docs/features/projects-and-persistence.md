# Projects and persistence

Status: Partial. PRD: [Data, storage and architecture](../PRD.md#data-storage-and-architecture), [History, variants and export](../PRD.md#history-variants-and-export). Related: [history.md](history.md), [library.md](library.md), [materials.md](materials.md), [glb-import.md](glb-import.md), [app-shell.md](app-shell.md).

## Purpose

Projects live in the browser's IndexedDB (Dexie database `room-planner`). On start the app reopens the last project, or creates one named "My home". The Projects dialog (the project-name button in the toolbar) opens, renames, deletes and exports projects, creates new ones and imports a `.roomplan` file. Every commit is autosaved 500 ms after the last change. Persistent storage is requested on the first save.

A project moves to another browser or computer as one `.roomplan` file: Export on a project's row downloads `<project name>.roomplan`, a zip with the project, the library items and materials it uses (with their calibration settings) and every model, thumbnail, photo and texture they name. Import (beside New project) picks such a file, checks it completely, writes it in one transaction and opens the project. History is not in the file: an imported project starts with an empty history, and the dialog says so. Export and import are desktop only, like the Projects dialog (the phone shell is view only, see [app-shell.md](app-shell.md)).

Differences from the PRD: there is no storage usage display, no 80% quota warning, no 7-day backup reminder, and no offline install (no manifest or service worker).

## Data model

- The `schemaVersion` below is independent of the app version in [versioning.md](versioning.md); an app release does not change it.
- Schema: `Project` in [types.ts](../../packages/schema/src/types.ts) (`schemaVersion` literal 2 (`CURRENT_SCHEMA_VERSION`; `migrateProject` runs each step from the stored version, and `migrations[1]` turns a lamp's `brightness` into `lumens`, see [environment-lighting.md](environment-lighting.md)); `site`; `levels`, `nodes`, `walls`, `rooms`, `openings`, `ceilings`, `variants`, `objects`, `parts`, `lights` as Records; `environment`). Room design variants (see [rooms.md](rooms.md)) use the version 2 fields as they were, so the designs and their objects, lamps and materials are saved with no schema change; compare mode is not saved. Validated by `projectSchema` in [zod.ts](../../packages/schema/src/zod.ts). `createEmptyProject` in [defaults.ts](../../packages/schema/src/defaults.ts) makes one "Level 1" and default `site` values.
- Migrations: `CURRENT_SCHEMA_VERSION`, `migrateProject` and `NewerSchemaError` in [migrate.ts](../../packages/schema/src/migrate.ts). The migrations map is empty.
- Dexie tables (version 1, [db.ts](../../apps/web/src/persistence/db.ts); version 2 adds `materials`, key `id`, and keeps every version 1 store, see [materials.md](materials.md)): `projects` (`ProjectRow` id, name, updatedAt, doc), `assets` (`AssetRow`, key = content hash), `library`, `history` (key `[projectId+seq]`), `snapshots` (defined, never written), `meta` (`lastProject`, `cursor:<projectId>`).
- Store slices in [projectStore.ts](../../apps/web/src/store/projectStore.ts): `project`, `history`, `journal`, `change`, `saveStatus`, `saveMessage`.
- `meta` key `lastExportAt`: the ISO time of the last `.roomplan` export from this browser, written after each export (`setLastExportAt`, read with `lastExportAt` in [projects.ts](../../apps/web/src/persistence/projects.ts)). Nothing shows it yet; the backup reminder will read it.
- `.roomplan` file (format version 1, `ROOMPLAN_FORMAT_VERSION`; constants, schemas and helpers in [roomplan.ts](../../packages/schema/src/roomplan.ts)), a zip with:
  - `manifest.json` - `roomplanManifestSchema`: `format` (`rightroom-3d.roomplan`), `formatVersion` (1), `appVersion` (the exporting build's `VERSION`), `schemaVersion` (of the project document), `exportedAt` (ISO), `assets` (`{path, hash, mime, bytes}` per asset, so the media type survives the trip).
  - `project.json` - the `Project` document exactly as stored in `projects.doc`.
  - `library.json` - `roomplanLibrarySchema`: `items` (the library items the project's placed copies name through `libraryItemId`) and `materials` (every material the project names, through `Part.materialId`, `RoomVariant.floorMaterialId` and `faceMaterials` of every design and `CeilingSection.materialId`, plus the materials those items' parts name), each validated with `libraryItemSchema` and `materialSchema`. Ids no stored row has (dangling references) are left out.
  - `assets/<sha256>.<ext>` - the bytes of every asset the project, those items and those materials name: mesh part `assetId`s, item `thumbnailAssetId`s and a photo material's `originalAssetId`, `albedoAssetId` and `normalAssetId`. Only referenced assets, never the whole table. The extension comes from the media type (`glb`, `png`, `jpg`, `webp`, otherwise `bin`). JSON entries are deflated; PNG, JPEG, WebP, GLB and other compressed media are stored at level 0.
  - Not in the file: history rows, the undo cursor, `lastProject`, snapshots, UI state and unused library rows.

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts), [defaults.ts](../../packages/schema/src/defaults.ts), [migrate.ts](../../packages/schema/src/migrate.ts) - types, validation, empty project, migration framework.
- [integrity.ts](../../packages/schema/src/integrity.ts) - `checkIntegrity`. Not called by the app.
- [ids.ts](../../packages/schema/src/ids.ts) - `newId` (nanoid, 12 chars).
- [roomplan.ts](../../packages/schema/src/roomplan.ts) - the `.roomplan` format, pure: `roomplanManifestSchema`, `parseRoomplanManifest` (refuses another format, a newer format version and, with `NewerSchemaError`, a newer project schema), `roomplanLibrarySchema`, `parseRoomplanLibrary` (no id twice); `libraryItemIdsOf`, `materialIdsOf`, `assetIdsOf` (the references walk); `assetPath`, `extForMime`, `isPrecompressed`, `roomplanFileName`; `isSafeEntryName` and `createEntryGuard` (path traversal, duplicate names, entry count and unpacked size caps, `ROOMPLAN_LIMITS`); `verifyAssets` (presence, path, size and SHA-256 of every required asset, with the hash function passed in); `canonicalJson`, `sameContent`, `remapProject`, `remapLibraryItem` and `planImport` (how an import joins an existing library); `RoomplanError`.

Web store:

- [projectStore.ts](../../apps/web/src/store/projectStore.ts) - `loadProject`, `drainJournal`, `setSaveStatus`.
- [journal.ts](../../apps/web/src/store/journal.ts) - `Journal`, `freshJournal`, `mergeJournal`: rows waiting to be written.

Persistence:

- [localPrefs.ts](../../apps/web/src/persistence/localPrefs.ts) - `readLocal`, `writeLocal`: the only access to `localStorage`, for per-device UI preferences (used by `uiStore`). Imports nothing from `store/` or `app/`.
- [db.ts](../../apps/web/src/persistence/db.ts) - `RoomPlannerDb`, `getDb`, `setDbForTests`.
- [projects.ts](../../apps/web/src/persistence/projects.ts) - `listProjects`, `createProject`, `renameProject`, `deleteProject`, `lastProjectId`, `setLastProject`.
- [load.ts](../../apps/web/src/persistence/load.ts) - `openProject`: one transaction reads the project, newest history rows, cursor and library; `meshAssetHashes` picks the assets to load.
- [autosave.ts](../../apps/web/src/persistence/autosave.ts) - `startAutosave`, `flushNow`, `requestPersistence`.
- [assets.ts](../../apps/web/src/persistence/assets.ts) - `putAsset` (SHA-256 content addressed), `putAssets` (the same for several blobs in one read-write transaction: a keys-only existence check and one `bulkPut`), `loadAssets` (one `bulkGet` for the hashes not in memory), `cachedAsset`, `cacheAsset`.
- [library.ts](../../apps/web/src/persistence/library.ts) - `putLibraryItem` and `deleteLibraryItem` (each one read-write transaction; a library thumbnail no longer named by any item or material is deleted, see [library.md](library.md)), `listLibrary`, `getLibraryItem`.
- [materials.ts](../../apps/web/src/persistence/materials.ts) - `listMaterials`, `putMaterial`, `putMaterials`, `deleteMaterial`.
- [storage.ts](../../apps/web/src/persistence/storage.ts) - `guarded` wrapper for storage calls that may throw.
- [roomplan.ts](../../apps/web/src/persistence/roomplan.ts) - `collectExport` (one read transaction), `buildRoomplanZip`, `exportProjectFile` (collect, zip, record `lastExportAt`), `readRoomplanZip` (fflate `unzipSync` behind the entry guard), `importRoomplan` (validate everything, then one read-write transaction). Loaded on demand with fflate, so neither is in the start-up bundle.

Web UI:

- [bootstrap.ts](../../apps/web/src/app/bootstrap.ts) - `bootstrap`, `switchProject`, `flushSave`.
- [ProjectsDialog.tsx](../../apps/web/src/app/ProjectsDialog.tsx) - open, rename, delete, export (`export-project-<name>`) per row; create; Import (`import-project`, which clicks the hidden file input `import-project-file`); a note that history is not exported; the message banner for progress and errors.
- [projectFile.ts](../../apps/web/src/app/projectFile.ts) - `exportProject` (flush, export, download), `importProjectFile` (size check, import, reload materials, `switchProject`), `downloadFile` (an object URL on a temporary link).
- [SaveStatus.tsx](../../apps/web/src/app/SaveStatus.tsx) - footer save indicator.

## Key flows

1. Boot: `App` effect calls `bootstrap` -> `startAutosave` -> `loadMaterials` (all materials, one read) -> `lastProjectId` -> `switchProject(id)`: `flushSave`, `openProject`, then `cancelAllTools`, `clearSelection`, library set, `loadProject`, `syncLinkedItems` (one unrecorded commit, see [library.md](library.md)), `setLastProject`. If nothing opens, `createProject(db, "My home")` then `loadProject`.
2. Save: `commit` -> autosave subscription (ignores `load` and `init` changes) -> 500 ms timer -> `flushNow`: `drainJournal`, status "saving", `requestPersistence`, one transaction that puts the full project document, deletes history rows after `journal.deleteAfter`, bulk-puts new rows, trims rows beyond the cap, and puts the cursor and `lastProject`. On error `mergeJournal` returns the rows to the journal and status becomes "error".
3. Projects dialog: open -> `switchProject`. Rename the current project -> `commit("Rename project")` plus `flushSave` (this is a history entry). Rename another project -> `renameProject` (direct write, no history). Delete -> `deleteProject` removes project, history rows and cursor in one transaction; the UI disables delete for the open project. Create -> `createProject` then `switchProject`.
4. Assets: GLB import calls `putAsset`; saving a library item stores its PNG thumbnail with `putAsset`; the material pipeline calls `putAssets` for an uploaded photo (the downscaled original) and for the baked albedo and normal textures (WebP, see [materials.md](materials.md)); bytes are cached in memory, and `loadAssets` bulk-reads the project's mesh assets when a project opens. A mesh whose bytes are still not in memory (a library GLB placed into a project opened in a later session) is read from IndexedDB on demand by `parseGlb`.
5. Export: the row's Export button -> `exportProject` -> `flushSave` (pending edits of the open project are stored first) -> `exportProjectFile` -> `collectExport`: one `db.transaction('r', projects, library, materials, assets)` reads the project row, `bulkGet`s the items its copies name, `bulkGet`s the materials, then `bulkGet`s the assets (four reads, none per item). A missing asset refuses the export. After the transaction `buildRoomplanZip` (fflate `zipSync`) builds the zip, `setLastExportAt` records the time, and `downloadFile` starts the download. The banner says "Exporting…", then "Exported … Its history is not included." or the reason it failed.
6. Import: Import -> file input -> `importProjectFile`: files over 1 GB are refused before reading; `importRoomplan`: `readRoomplanZip` (every entry name and declared size passes `createEntryGuard` before anything is unpacked; fflate unpacks each entry into a buffer of its declared size, and an entry that unpacks to another size is refused) -> `parseRoomplanManifest` -> `parseProject` on `project.json` (migrations run; a newer schema is refused with `NewerSchemaError`) -> `parseRoomplanLibrary` -> `verifyAssets` for `assetIdsOf(project, items, materials)` (SHA-256 with `crypto.subtle`). Then one `db.transaction('rw', projects, library, materials, assets, history, meta)`: `bulkGet` the stored items and materials with the imported ids, a keys-only asset check and a project id count, `planImport`, then `bulkPut` the new assets, items and materials, `put` the project, and delete any history rows and cursor left under the project id. After it, `loadMaterials` re-reads the materials store and `switchProject` opens the project (it reads the library into the library store). The banner says it was imported with an empty history, whether it became a new project, and how many items or materials were added as copies; a refused file shows the reason and the dialog stays open.
7. Import merge (`planImport`, pure): materials first, then library items (compared after their part materials are remapped), then the project. A row whose id is free is written as it is; a row whose id holds identical content (`sameContent`, key order ignored) is skipped; a row whose id holds different content is written under a fresh id and every reference is remapped: part, floor, wall-face and ceiling materials, item part materials and the placed copies' `libraryItemId`. The project keeps its id unless a stored project has it; then it gets a fresh id (`doc.id`) and the name is unchanged. Assets are content addressed, so one whose hash is stored is skipped.

## Rules and invariants

- The placeholder store project (change kind `init`) is never written.
- The project document and its new history rows are written in one transaction.
- Every read is validated with zod. A document that fails validation is not overwritten; bootstrap then creates "My home", and the next flush records that as `lastProject`, so the broken project is not reopened automatically.
- Library items and materials are global, not keyed by project. Deleting a project does not delete its assets, library items or materials. Material edits bypass `commit`, history and autosave.
- Batch database work in one transaction; no per-item loops.
- Export reads in one read transaction and builds the zip after it; nothing that is not IndexedDB is awaited inside it.
- Import is all or nothing: every check (zip, names, sizes, manifest, project, library, every asset hash) runs before the write transaction, and any failure inside it aborts the whole transaction.
- The `.roomplan` file is untrusted input: entry names with `..`, `.`, empty segments, a leading `/`, a drive letter, a backslash or control characters are refused; at most 10000 entries, 1 GB unpacked in total and 256 MB per JSON entry (`ROOMPLAN_LIMITS`); entries other than the three JSON files and `assets/<sha256>.<ext>` are not unpacked. Every asset's bytes must hash to its name; only assets the project, items and materials name are written.
- An exported project imported into a fresh database is identical: the project document, the library items and materials deep-equal, and the asset bytes and media types are the same.
- An imported project has no history; its undo log starts empty.

## Tests

- [glbParse.test.ts](../../apps/web/src/viewport3d/glbParse.test.ts) - a model that is only in `db.assets` loads and parses; a failed parse is retried.
- [persistence.test.ts](../../apps/web/src/persistence/persistence.test.ts) - autosave, `openProject`, project list operations, history load, open-time library sync saved without history rows.
- [library.test.ts](../../apps/web/src/persistence/library.test.ts) - library item delete and update in one transaction, thumbnail clean-up, copies of a deleted item detached on open.
- [ProjectsDialog.test.tsx](../../apps/web/src/app/ProjectsDialog.test.tsx) - rename; Export downloads `<name>.roomplan` and records `lastExportAt`; Import opens the project with an empty history and refreshes the materials and library stores; a refused file shows its reason and keeps the dialog open; the Import button opens the file picker.
- [roomplan.test.ts](../../packages/schema/src/roomplan.test.ts) - the references walk, file and asset names, path traversal, the entry guard's caps, the manifest (newer format and newer schema refused), the library (duplicate ids), `verifyAssets` (missing, wrong path, hash mismatch), `canonicalJson`, remapping and `planImport` (identical rows skipped, changed rows copied under fresh ids, items compared after material remap, fresh project id).
- [roomplan.test.ts](../../apps/web/src/persistence/roomplan.test.ts) (fake-indexeddb) - export reads in one `'r'` transaction and includes only referenced rows and assets; the zip's entries; level 0 for compressed assets; a missing asset refuses the export; the round trip into a fresh database (project, items, materials and asset bytes equal, no history); a second import becomes a new project and reuses identical rows; changed rows are imported as copies and relinked; leftover history under the id is removed; refused files (not a zip, missing or broken JSON, invalid project, another format, newer schema, missing or damaged asset, path traversal, entry, size and file caps, a lying size header) and a failing write leave the database empty.
- [roomplan.spec.ts](../../e2e/roomplan.spec.ts) - draw a room with a floor material, save a cabinet with a thumbnail as a linked library item, export through the download, import into a fresh browser context with `setInputFiles`: the project equals the original through the test hook, history is empty, the thumbnail and material are there; a second import into the first browser is a new project; a non-zip file is refused with a message.
- [materials.test.ts](../../apps/web/src/persistence/materials.test.ts) - the version 1 to 2 upgrade keeps existing data. `putAssets` is covered in [persistence.test.ts](../../apps/web/src/persistence/persistence.test.ts) (one transaction, no blob reads, duplicates stored once) and through [uploadPhoto.test.ts](../../apps/web/src/materials/uploadPhoto.test.ts), [CalibrationDialog.test.tsx](../../apps/web/src/materials/CalibrationDialog.test.tsx) and [thumbnails.test.ts](../../apps/web/src/materials/thumbnails.test.ts).
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - `parseProject`, migration framework, `checkIntegrity` (including object variants).
- [variants.spec.ts](../../e2e/variants.spec.ts) - a room's designs, their objects and the active design survive a reload; compare mode does not.
- [persistence.spec.ts](../../e2e/persistence.spec.ts) - reload keeps the drawing and undo; reloading twice keeps the same project.

## Known gaps and decisions

- No `navigator.storage.estimate` use, no quota warning, no backup reminder (the `lastExportAt` it will read is recorded), no PWA.
- Decision: history and the undo cursor are not exported; an imported project starts with an empty history. The file is for moving or backing up the design, and history rows can be far larger than the project.
- Decision: the manifest lists every asset with its media type (beyond the format name and versions), so a photo's exact type survives the trip and the import can check presence and size before hashing.
- Decision: a project that names an asset no longer in IndexedDB cannot be exported (the message names the asset), because the file could not be imported again.
- Export and import run on the main thread (`zipSync`, `unzipSync`) and hold the whole file in memory with the assets; a very large project can pause the page for a moment. The file and the unpacked entries are capped at 1 GB.
- Assets in the file that nothing references are ignored; references to library items or materials that are missing at export time stay dangling, as they were.
- Export and import are desktop only (the Projects dialog is hidden on phones). There is no toolbar entry for exporting the open project; its row in the Projects dialog does it.
- The `snapshots` table is never written (TECH_SPEC expects periodic snapshots and history roll-up). The history cap just deletes the oldest rows.
- The whole project document is rewritten on every flush (TECH_SPEC expects patches).
- Assets are never garbage-collected, except library thumbnails (deleted with their item, or when an update replaces them, if no other item or material names them). Deleting a project leaves its assets; deleting a photo material or calibrating it again leaves its photo and textures too (assets are content addressed and may be shared, so nothing deletes them). Photos and textures can use a lot of space (each up to 4096 px); the storage warning is not built.
- `checkIntegrity` is never run on open; dangling references load silently.
- No migration exists yet, only the framework.
- Opening a project with stale linked library copies marks it unsaved, so autosave rewrites the document and cursor, but no history rows are written. An older undo entry can bring stale part data back until the next open re-syncs it.
- `DEFAULT_WALL_THICKNESS` and `DEFAULT_CEILING_HEIGHT` in `defaults.ts` are unused.
