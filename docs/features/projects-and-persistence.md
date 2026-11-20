# Projects and persistence

Status: Partial. PRD: [Data, storage and architecture](../PRD.md#data-storage-and-architecture), [History, variants and export](../PRD.md#history-variants-and-export). Related: [history.md](history.md), [library.md](library.md), [materials.md](materials.md), [glb-import.md](glb-import.md), [app-shell.md](app-shell.md).

## Purpose

Projects live in the browser's IndexedDB (Dexie database `room-planner`). On start the app reopens the last project, or creates one named "My home". The Projects dialog (the project-name button in the toolbar) opens, renames and deletes projects and creates new ones. Every commit is autosaved 500 ms after the last change. Persistent storage is requested on the first save.

Differences from the PRD: there is no `.roomplan` zip export or import, no storage usage display, no 80% quota warning, no 7-day backup reminder, and no offline install (no manifest or service worker).

## Data model

- The `schemaVersion` below is independent of the app version in [versioning.md](versioning.md); an app release does not change it.
- Schema: `Project` in [types.ts](../../packages/schema/src/types.ts) (`schemaVersion` literal 2 (`CURRENT_SCHEMA_VERSION`; `migrateProject` runs each step from the stored version, and `migrations[1]` turns a lamp's `brightness` into `lumens`, see [environment-lighting.md](environment-lighting.md)); `site`; `levels`, `nodes`, `walls`, `rooms`, `openings`, `ceilings`, `variants`, `objects`, `parts`, `lights` as Records; `environment`). Room design variants (see [rooms.md](rooms.md)) use the version 2 fields as they were, so the designs and their objects, lamps and materials are saved with no schema change; compare mode is not saved. Validated by `projectSchema` in [zod.ts](../../packages/schema/src/zod.ts). `createEmptyProject` in [defaults.ts](../../packages/schema/src/defaults.ts) makes one "Level 1" and default `site` values.
- Migrations: `CURRENT_SCHEMA_VERSION`, `migrateProject` and `NewerSchemaError` in [migrate.ts](../../packages/schema/src/migrate.ts). The migrations map is empty.
- Dexie tables (version 1, [db.ts](../../apps/web/src/persistence/db.ts); version 2 adds `materials`, key `id`, and keeps every version 1 store, see [materials.md](materials.md)): `projects` (`ProjectRow` id, name, updatedAt, doc), `assets` (`AssetRow`, key = content hash), `library`, `history` (key `[projectId+seq]`), `snapshots` (defined, never written), `meta` (`lastProject`, `cursor:<projectId>`).
- Store slices in [projectStore.ts](../../apps/web/src/store/projectStore.ts): `project`, `history`, `journal`, `change`, `saveStatus`, `saveMessage`.

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts), [defaults.ts](../../packages/schema/src/defaults.ts), [migrate.ts](../../packages/schema/src/migrate.ts) - types, validation, empty project, migration framework.
- [integrity.ts](../../packages/schema/src/integrity.ts) - `checkIntegrity`. Not called by the app.
- [ids.ts](../../packages/schema/src/ids.ts) - `newId` (nanoid, 12 chars).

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

Web UI:

- [bootstrap.ts](../../apps/web/src/app/bootstrap.ts) - `bootstrap`, `switchProject`, `flushSave`.
- [ProjectsDialog.tsx](../../apps/web/src/app/ProjectsDialog.tsx) - open, rename, delete, create.
- [SaveStatus.tsx](../../apps/web/src/app/SaveStatus.tsx) - footer save indicator.

## Key flows

1. Boot: `App` effect calls `bootstrap` -> `startAutosave` -> `loadMaterials` (all materials, one read) -> `lastProjectId` -> `switchProject(id)`: `flushSave`, `openProject`, then `cancelAllTools`, `clearSelection`, library set, `loadProject`, `syncLinkedItems` (one unrecorded commit, see [library.md](library.md)), `setLastProject`. If nothing opens, `createProject(db, "My home")` then `loadProject`.
2. Save: `commit` -> autosave subscription (ignores `load` and `init` changes) -> 500 ms timer -> `flushNow`: `drainJournal`, status "saving", `requestPersistence`, one transaction that puts the full project document, deletes history rows after `journal.deleteAfter`, bulk-puts new rows, trims rows beyond the cap, and puts the cursor and `lastProject`. On error `mergeJournal` returns the rows to the journal and status becomes "error".
3. Projects dialog: open -> `switchProject`. Rename the current project -> `commit("Rename project")` plus `flushSave` (this is a history entry). Rename another project -> `renameProject` (direct write, no history). Delete -> `deleteProject` removes project, history rows and cursor in one transaction; the UI disables delete for the open project. Create -> `createProject` then `switchProject`.
4. Assets: GLB import calls `putAsset`; saving a library item stores its PNG thumbnail with `putAsset`; the material pipeline calls `putAssets` for an uploaded photo (the downscaled original) and for the baked albedo and normal textures (WebP, see [materials.md](materials.md)); bytes are cached in memory, and `loadAssets` bulk-reads the project's mesh assets when a project opens. A mesh whose bytes are still not in memory (a library GLB placed into a project opened in a later session) is read from IndexedDB on demand by `parseGlb`.

## Rules and invariants

- The placeholder store project (change kind `init`) is never written.
- The project document and its new history rows are written in one transaction.
- Every read is validated with zod. A document that fails validation is not overwritten; bootstrap then creates "My home", and the next flush records that as `lastProject`, so the broken project is not reopened automatically.
- Library items and materials are global, not keyed by project. Deleting a project does not delete its assets, library items or materials. Material edits bypass `commit`, history and autosave.
- Batch database work in one transaction; no per-item loops.

## Tests

- [glbParse.test.ts](../../apps/web/src/viewport3d/glbParse.test.ts) - a model that is only in `db.assets` loads and parses; a failed parse is retried.
- [persistence.test.ts](../../apps/web/src/persistence/persistence.test.ts) - autosave, `openProject`, project list operations, history load, open-time library sync saved without history rows.
- [library.test.ts](../../apps/web/src/persistence/library.test.ts) - library item delete and update in one transaction, thumbnail clean-up, copies of a deleted item detached on open.
- [ProjectsDialog.test.tsx](../../apps/web/src/app/ProjectsDialog.test.tsx) - rename.
- [materials.test.ts](../../apps/web/src/persistence/materials.test.ts) - the version 1 to 2 upgrade keeps existing data. `putAssets` is covered in [persistence.test.ts](../../apps/web/src/persistence/persistence.test.ts) (one transaction, no blob reads, duplicates stored once) and through [uploadPhoto.test.ts](../../apps/web/src/materials/uploadPhoto.test.ts), [CalibrationDialog.test.tsx](../../apps/web/src/materials/CalibrationDialog.test.tsx) and [thumbnails.test.ts](../../apps/web/src/materials/thumbnails.test.ts).
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - `parseProject`, migration framework, `checkIntegrity` (including object variants).
- [variants.spec.ts](../../e2e/variants.spec.ts) - a room's designs, their objects and the active design survive a reload; compare mode does not.
- [persistence.spec.ts](../../e2e/persistence.spec.ts) - reload keeps the drawing and undo; reloading twice keeps the same project.

## Known gaps and decisions

- No `.roomplan` export or import, no `navigator.storage.estimate` use, no quota warning, no backup reminder, no PWA.
- The `snapshots` table is never written (TECH_SPEC expects periodic snapshots and history roll-up). The history cap just deletes the oldest rows.
- The whole project document is rewritten on every flush (TECH_SPEC expects patches).
- Assets are never garbage-collected, except library thumbnails (deleted with their item, or when an update replaces them, if no other item or material names them). Deleting a project leaves its assets; deleting a photo material or calibrating it again leaves its photo and textures too (assets are content addressed and may be shared, so nothing deletes them). Photos and textures can use a lot of space (each up to 4096 px); the storage warning is not built.
- `checkIntegrity` is never run on open; dangling references load silently.
- No migration exists yet, only the framework.
- Opening a project with stale linked library copies marks it unsaved, so autosave rewrites the document and cursor, but no history rows are written. An older undo entry can bring stale part data back until the next open re-syncs it.
- `DEFAULT_WALL_THICKNESS` and `DEFAULT_CEILING_HEIGHT` in `defaults.ts` are unused.
