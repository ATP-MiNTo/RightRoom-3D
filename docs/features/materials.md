# Materials

Status: Partial. PRD: [Textures and calibration](../PRD.md#textures-and-calibration). Related: [library.md](library.md), [projects-and-persistence.md](projects-and-persistence.md), [app-shell.md](app-shell.md), [viewport-3d.md](viewport-3d.md), [rooms.md](rooms.md), [walls.md](walls.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md), [objects.md](objects.md), [derived-state-and-workers.md](derived-state-and-workers.md), [history.md](history.md).

## Purpose

A global material library, separate from any project, that holds the user's surface materials. The library starts empty. Today the only kind that can be made is a colour fill (a hex colour plus roughness, for painted walls), through the Materials dialog (toolbar Materials button). Materials can be listed, renamed, recoloured, given a roughness (slider from Matte on the left to Gloss on the right) and deleted.

A library material can be applied to a wall face, a floor, a ceiling section, a whole object or a single part, with a `MaterialPicker` (a select of the library by name with a swatch, "None / default", and a "Manage materials" link that opens the dialog). The 3D view draws colour fills with the material's colour and roughness. Applying is a project commit (undoable); editing a material in the library is not.

Differences from the PRD: photo materials and the calibration popup are not built, so a photo material (which cannot be created yet) would draw as the flat grey fallback. The data model already carries the full photo shape and calibration settings so later work needs no schema change.

## Data model

- `Material {id, name, source, roughness}` in [types.ts](../../packages/schema/src/types.ts). `source` is `{kind: 'color', hex}` or `{kind: 'photo', originalAssetId, albedoAssetId, normalAssetId?, realSize: {w, h}, tiling, calibration}`. `roughness` follows the three.js convention, 0 glossy to 1 matte; the dialog's slider shows `1 - roughness`, so Matte is on the left and Gloss on the right. `realSize` is integer mm.
- `CalibrationSettings` (same file): `perspective.corners` (four points in image-normalised 0..1 coordinates), `scale.line?` (optional line over a known length in mm), `neutralLight {picked?, gain {r,g,b}, exposure}`, `evenOut` (0..1), `hue` (-180..180), `saturation` (-1..1), `seamless {on, blendWidth}`, `relief` (0..1). Roughness stays on the material.
- `materialSchema`, `calibrationSettingsSchema`, `parseMaterial` in [zod.ts](../../packages/schema/src/zod.ts). Hex must be `#rrggbb`.
- `createColorMaterial(id, name, hex, roughness?)`, `createDefaultCalibration`, `DEFAULT_ROUGHNESS` (0.9) in [defaults.ts](../../packages/schema/src/defaults.ts).
- Materials are library-global, not part of `Project`, so `schemaVersion` is unchanged. A project only stores material ids, in fields that already existed:
  - wall face: `RoomVariant.faceMaterials["<wallId>:<left|right>"]` of the active variant of the room the face looks into (`faceKey`, `parseFaceKey`, `FaceSide` in [faces.ts](../../packages/schema/src/faces.ts));
  - floor: `RoomVariant.floorMaterialId` of the room's active variant;
  - ceiling section: `CeilingSection.materialId`;
  - object or part: `Part.materialId` (applying to an object sets it on every part).
- A missing key means "none / default"; the field is deleted, never set to `undefined`.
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

Applying:

- [surfaceMaterials.ts](../../apps/web/src/store/surfaceMaterials.ts) - the apply actions `setFaceMaterial`, `setRoomWallsMaterial`, `setFloorMaterial`, `setCeilingMaterial`, `setObjectMaterial`, `setPartMaterial` (one `commit` each, `null` clears), and the read selectors `faceMaterialOf`, `faceHasRoom`, `floorMaterialOf`, `roomWallsMaterialOf`, `objectMaterialOf` (returns `MIXED_MATERIAL` when parts differ), `hasPaintableParts`.
- [MaterialPicker.tsx](../../apps/web/src/app/MaterialPicker.tsx) - the reusable picker. Used in `WallPanel` (per face) and `CeilingPanel` in [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx), `RoomPanel` (floor, and "All walls of this room"), `ObjectInspector` (whole object, and the part view), and `MultiSelectPanel` (all selected objects).
- [uiStore.ts](../../apps/web/src/store/uiStore.ts) - `materialsOpen`, `setMaterialsOpen`: whether the dialog is open, shared by the toolbar button and the picker's link.
- 3D: [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) (`syncGroups`, `restyleGroups`, `materialGroupsInfo`), [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) (`PartMesh`), and the worker path described in [derived-state-and-workers.md](derived-state-and-workers.md).

## Key flows

1. Boot: `bootstrap` -> `loadMaterials` -> `listMaterials` (one `toArray`) -> `useMaterials.set`.
2. Add: form (name and valid hex) -> `addColorMaterial` -> `putMaterial` -> state updated. Each edit writes to IndexedDB first and updates state only on success; on failure `guarded` reports it in the save status and the list is unchanged.
3. Edit: name input commits on blur or Enter (`renameMaterial`). The roughness slider and the colour fields save once, 250 ms after the last change (and on blur or when the dialog closes), through `updateMaterial`.
4. Delete: confirm -> `removeMaterial` -> `deleteMaterial` -> entry removed from state. Surfaces that still hold the id keep it and draw in their default colour.
5. Apply: a panel's `MaterialPicker` `onChange` -> one of the `surfaceMaterials` actions -> `commit("Set <surface> material", recipe)` (labels: "Set wall material", "Set room wall material", "Set floor material", "Set ceiling material", "Set object material", "Set part material"). A face, floor or ceiling change reaches the worker through `computeDirty` and `sliceOf`; an object or part change re-renders `PartMesh` through `usePart`. See [viewport-3d.md](viewport-3d.md).
6. Library edit of an applied material: `useMaterials` changes -> `LevelGeometry` restyles the existing three.js materials (colour, roughness) and calls `invalidate`; `PartMesh` re-renders through `useMaterial`. No geometry is rebuilt and the worker is not asked.

## Rules and invariants

- Material edits are library edits, not project commits: they create no history entry, are not undoable, and do not touch autosave or the project's saved state. Same as library items.
- Writes in `materialStore` run one at a time through a queue, so overlapping edits (for example a roughness and a colour change) each build on the previous result.
- Every read is validated with zod. A row that fails validation is skipped and left in the database, never deleted or overwritten by a load.
- Use `useMaterial(id)` so a component re-renders only when its own material changes. `selectMaterialIds` returns a new array: call it in `useMemo`, not as a store selector.
- Roughness is clamped to 0..1 on write. Hex is stored lowercase.
- A material id in the project that is missing from the library (deleted, or from another browser) never throws: the surface draws in its default colour, the picker shows "Deleted material (default colour)", and `checkIntegrity` does not check the library. `checkIntegrity` does check that every `faceMaterials` key is `<wallId>:<left|right>` with an existing wall, and that every variant belongs to an existing room.
- A face material belongs to a wall that bounds the room: `reconcile` drops `faceMaterials` keys of walls that left a room, a removed room takes its variants with it, and `nodeAt` copies a split wall's face materials to the new piece.
- Every apply is exactly one commit, also "All walls of this room" and applying to several selected objects. Setting the value a surface already has commits nothing.
- Geometry stays merged per material: draw calls are the number of distinct material ids in use per surface type (walls, floors, ceilings), not the number of faces or rooms.
- Lengths in a material (`realSize`, scale line) are integer mm.
- The dialog is a lazy chunk and must stay out of the start-up bundle.

## Tests

- [materials.test.ts](../../packages/schema/src/materials.test.ts) - schema, factory, calibration ranges.
- [materials.test.ts](../../apps/web/src/persistence/materials.test.ts) - list, put, delete, invalid rows, the version 1 to 2 upgrade keeping data.
- [materialStore.test.ts](../../apps/web/src/store/materialStore.test.ts) - actions, storage failure, no history entries, overlapping updates, fallback colour.
- [surfaceMaterials.test.ts](../../apps/web/src/store/surfaceMaterials.test.ts) - every apply action (labels, one commit, undo, clearing, locked and mesh parts), face materials following splits and room changes, `computeDirty` for each surface, `sliceOf`.
- [faces.test.ts](../../packages/schema/src/faces.test.ts) - face keys, document round trip, the new integrity checks.
- [MaterialPicker.test.tsx](../../apps/web/src/app/MaterialPicker.test.tsx) - the picker and its use in the wall, room, ceiling, object, part and multi-selection panels.
- [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - one mesh per material id, fallback colours, disposal, restyle without touching geometry. Grouping in the worker is tested in [geometryCore.test.ts](../../apps/web/src/workers/geometryCore.test.ts), [meshCache.test.ts](../../apps/web/src/viewport3d/meshCache.test.ts) and [walls.test.ts](../../packages/geometry/src/walls.test.ts).
- [MaterialsDialog.test.tsx](../../apps/web/src/app/MaterialsDialog.test.tsx) - empty state, add, rename, roughness and colour edits, delete.
- [materials.spec.ts](../../e2e/materials.spec.ts) - add a colour material, reload, still listed.
- [materials-apply.spec.ts](../../e2e/materials-apply.spec.ts) - apply a colour to a floor, a wall face, the ceiling, an object and a part, check the 3D material groups and colours, reload; a colour edit repaints with no geometry rebuild; undo, and a deleted material falling back to the default colour.

## Known gaps and decisions

- Not built: photo upload (JPG, PNG, WebP, HEIC, 4096 px cap), the calibration popup and its shader pipeline, reopening calibration, relief and normal maps.
- Known gap: exterior wall faces (faces that look into no room) cannot take a material. Their picker is disabled. Faces are stored per room variant, so a face needs a room.
- Known gap: imported GLB mesh parts keep their embedded materials. Applying to an object skips them, the part picker is disabled for them, and "Imported models keep their own materials" is shown.
- Known gap: skirting, crown, door and window frames, glass, bulkheads and the top and ends of a wall use fixed colours. Only the two large faces of a wall take the face material.
- Known gap: no "apply to selected walls" for several walls at once; the wall panel handles one wall, and "All walls of this room" is the bulk route.
- Photo materials render as the flat grey fallback (`materialColorHex`) until textures are built. A colour fill draws with its colour and roughness.
- Library items reference materials by id, because `PartTemplate` carries `materialId` (it is in `TEMPLATE_KEYS`). The material library is global, so a copy placed in the same browser keeps its look; in another browser the id is missing and the part draws in its default colour. Nothing is copied.
- Not built: material export or import (`library.json` in the `.roomplan` zip), and thumbnails.
- Decision: KTX2 compression of albedo and normal outputs is deferred to M4/M5; earlier work may store plain image assets.
- Decision: materials live in their own table and store, not in `library` or `Project`, so the project schema version does not change.
- Deleting a material is not blocked by use. Dangling ids are kept in the project and draw in the default colour (see Rules and invariants); they are not cleaned up.
- Applying is a project commit, so it is undoable and labelled; library edits are still not.
- No property hints were added; the dialog and the picker have no entries in the hints table (the picker takes no `hint` prop).
