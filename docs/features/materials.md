# Materials

Status: Partial. PRD: [Textures and calibration](../PRD.md#textures-and-calibration). Related: [library.md](library.md), [projects-and-persistence.md](projects-and-persistence.md), [app-shell.md](app-shell.md), [viewport-3d.md](viewport-3d.md).

## Purpose

A global material library, separate from any project, that holds the user's surface materials. The library starts empty. Today the only kind that can be made is a colour fill (a hex colour plus roughness, for painted walls), through the Materials dialog (toolbar Materials button). Materials can be listed, renamed, recoloured, given a roughness (slider from Matte on the left to Gloss on the right) and deleted.

Differences from the PRD: photo materials and the calibration popup are not built, and materials cannot yet be applied to a wall face, floor, ceiling section, object or part. The 3D view still uses fixed colours. The data model already carries the full photo shape and calibration settings so later work needs no schema change.

## Data model

- `Material {id, name, source, roughness}` in [types.ts](../../packages/schema/src/types.ts). `source` is `{kind: 'color', hex}` or `{kind: 'photo', originalAssetId, albedoAssetId, normalAssetId?, realSize: {w, h}, tiling, calibration}`. `roughness` follows the three.js convention, 0 glossy to 1 matte; the dialog's slider shows `1 - roughness`, so Matte is on the left and Gloss on the right. `realSize` is integer mm.
- `CalibrationSettings` (same file): `perspective.corners` (four points in image-normalised 0..1 coordinates), `scale.line?` (optional line over a known length in mm), `neutralLight {picked?, gain {r,g,b}, exposure}`, `evenOut` (0..1), `hue` (-180..180), `saturation` (-1..1), `seamless {on, blendWidth}`, `relief` (0..1). Roughness stays on the material.
- `materialSchema`, `calibrationSettingsSchema`, `parseMaterial` in [zod.ts](../../packages/schema/src/zod.ts). Hex must be `#rrggbb`.
- `createColorMaterial(id, name, hex, roughness?)`, `createDefaultCalibration`, `DEFAULT_ROUGHNESS` (0.9) in [defaults.ts](../../packages/schema/src/defaults.ts).
- Materials are library-global, not part of `Project`, so `schemaVersion` is unchanged.
- Dexie table `materials` (key `id`), added in database version 2 in [db.ts](../../apps/web/src/persistence/db.ts).
- `useMaterials {items: Record<Id, Material>, loaded, set}` in [materialStore.ts](../../apps/web/src/store/materialStore.ts).

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts), [defaults.ts](../../packages/schema/src/defaults.ts) - types, validators, factories.

Web persistence:

- [materials.ts](../../apps/web/src/persistence/materials.ts) - `listMaterials` (one bulk read, invalid rows skipped), `putMaterial`, `putMaterials`, `deleteMaterial` (variadic, one bulk transaction).
- [db.ts](../../apps/web/src/persistence/db.ts) - Dexie version 2.

Web store:

- [materialStore.ts](../../apps/web/src/store/materialStore.ts) - `loadMaterials`, `addColorMaterial`, `updateMaterial`, `renameMaterial`, `removeMaterial`, the per-entity selector `useMaterial(id)`, `selectMaterialIds`, and `materialColorHex(material | undefined)`, the flat colour later renderers use (grey `#cccccc` for photo or missing materials).

Web UI:

- [MaterialsDialog.tsx](../../apps/web/src/app/MaterialsDialog.tsx) - the dialog (default export, lazy-loaded): `MaterialRow` per material, add form.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - the `open-materials` button. [Shell.tsx](../../apps/web/src/app/Shell.tsx) - toggle state and `Suspense`-wrapped lazy mount.
- [bootstrap.ts](../../apps/web/src/app/bootstrap.ts) - `bootstrap` calls `loadMaterials` before opening a project.

## Key flows

1. Boot: `bootstrap` -> `loadMaterials` -> `listMaterials` (one `toArray`) -> `useMaterials.set`.
2. Add: form (name and valid hex) -> `addColorMaterial` -> `putMaterial` -> state updated. Each edit writes to IndexedDB first and updates state only on success; on failure `guarded` reports it in the save status and the list is unchanged.
3. Edit: name input commits on blur or Enter (`renameMaterial`). The roughness slider and the colour fields save once, 250 ms after the last change (and on blur or when the dialog closes), through `updateMaterial`.
4. Delete: confirm -> `removeMaterial` -> `deleteMaterial` -> entry removed from state.

## Rules and invariants

- Material edits are library edits, not project commits: they create no history entry, are not undoable, and do not touch autosave or the project's saved state. Same as library items.
- Writes in `materialStore` run one at a time through a queue, so overlapping edits (for example a roughness and a colour change) each build on the previous result.
- Every read is validated with zod. A row that fails validation is skipped and left in the database, never deleted or overwritten by a load.
- Use `useMaterial(id)` so a component re-renders only when its own material changes. `selectMaterialIds` returns a new array: call it in `useMemo`, not as a store selector.
- Roughness is clamped to 0..1 on write. Hex is stored lowercase.
- Lengths in a material (`realSize`, scale line) are integer mm.
- The dialog is a lazy chunk and must stay out of the start-up bundle.

## Tests

- [materials.test.ts](../../packages/schema/src/materials.test.ts) - schema, factory, calibration ranges.
- [materials.test.ts](../../apps/web/src/persistence/materials.test.ts) - list, put, delete, invalid rows, the version 1 to 2 upgrade keeping data.
- [materialStore.test.ts](../../apps/web/src/store/materialStore.test.ts) - actions, storage failure, no history entries, overlapping updates, fallback colour.
- [MaterialsDialog.test.tsx](../../apps/web/src/app/MaterialsDialog.test.tsx) - empty state, add, rename, roughness and colour edits, delete.
- [materials.spec.ts](../../e2e/materials.spec.ts) - add a colour material, reload, still listed.

## Known gaps and decisions

- Not built: photo upload (JPG, PNG, WebP, HEIC, 4096 px cap), the calibration popup and its shader pipeline, reopening calibration, relief and normal maps.
- Not built: applying a material to a wall face, floor, ceiling section, object or part. `materialId` fields on the project are not set by any UI, and the 3D view ignores materials.
- Not built: material export or import (`library.json` in the `.roomplan` zip), and thumbnails.
- Decision: KTX2 compression of albedo and normal outputs is deferred to M4/M5; earlier work may store plain image assets.
- Decision: materials live in their own table and store, not in `library` or `Project`, so the project schema version does not change.
- Deleting a material is not blocked by use, because nothing references materials yet. Handle dangling `materialId`s when applying is built (fall back through `materialColorHex`).
- No property hints were added; the dialog has no entries in the hints table.
