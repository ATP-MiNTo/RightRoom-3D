# Materials

Status: Built. PRD: [Textures and calibration](../PRD.md#textures-and-calibration). Related: [library.md](library.md), [projects-and-persistence.md](projects-and-persistence.md), [app-shell.md](app-shell.md), [viewport-3d.md](viewport-3d.md), [rooms.md](rooms.md), [walls.md](walls.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md), [objects.md](objects.md), [derived-state-and-workers.md](derived-state-and-workers.md), [history.md](history.md), [calibration pipeline](../TECH_SPEC.md#texture-calibration).

## Purpose

A global material library, separate from any project, that holds the user's surface materials. The library starts empty. Two kinds can be made, through the Materials dialog (toolbar Materials button):

- A colour fill: a hex colour plus roughness, for painted walls.
- A photo material: an uploaded photo (JPG, PNG, WebP or HEIC) that the calibration popup turns into a real-scale texture. The popup opens on every upload and again from "Calibrate again" on a photo row. Materials can be listed, renamed, given a roughness (slider from Matte on the left to Gloss on the right), recoloured (colour fills), recalibrated (photo materials) and deleted.

A library material can be applied to a wall face, a floor, a ceiling section, a whole object or a single part, with a `MaterialPicker` (a select of the library by name with a swatch, "None / default", and a "Manage materials" link that opens the dialog). The 3D view draws colour fills with the material's colour and roughness, and photo materials with their albedo and normal textures at the real size (1 UV unit is 1 m, so a 60 x 60 cm tile shows exactly 6 tiles across 360 cm). At quality levels 4 and 5 a surface whose material is glossier than roughness 0.6 (towards Gloss on the slider) also shows screen-space reflections of the room, strongest at roughness 0 (see [environment-lighting.md](environment-lighting.md)); default roughness values are unchanged, so nothing reflects until the slider is moved. Applying is a project commit (undoable); editing a material in the library is not.

Differences from the PRD and TECH_SPEC:

- Albedo and normal outputs are stored as WebP blobs, not KTX2; GPU size selection by quality level comes with M4 and M5. See Known gaps.
- Quality levels do not exist yet, so the relief normal map is always generated when relief is above 0.
- The calibration is a pure CPU pipeline in a Web Worker, not GPU shader passes. The result is the same sequence of steps.
- There is no AI de-lighting. Neutral light is manual: the eyedropper and an exposure slider. The albedo is stored without scene light baked in.
- Calibration is not blocked on small screens (the PRD calls it desktop-only); like the rest of the app it just wants a wide window.

## Data model

- `Material {id, name, source, roughness}` in [types.ts](../../packages/schema/src/types.ts). `source` is `{kind: 'color', hex}` or `{kind: 'photo', originalAssetId, albedoAssetId, normalAssetId?, realSize: {w, h}, tiling, calibration}`. `roughness` follows the three.js convention, 0 glossy to 1 matte; the dialog's slider shows `1 - roughness`, so Matte is on the left and Gloss on the right. `realSize` is integer mm.
- `CalibrationSettings` (same file): `perspective.corners` (four points in image-normalised 0..1 coordinates), `scale.line?` (optional line over a known length in mm), `neutralLight {picked?, gain {r,g,b}, exposure}`, `evenOut` (0..1), `hue` (-180..180), `saturation` (-1..1), `seamless {on, blendWidth}`, `relief` (0..1). Roughness stays on the material.
- `materialSchema`, `calibrationSettingsSchema`, `parseMaterial` in [zod.ts](../../packages/schema/src/zod.ts). Hex must be `#rrggbb`.
- `createColorMaterial(id, name, hex, roughness?)`, `createDefaultCalibration`, `DEFAULT_ROUGHNESS` (0.9) in [defaults.ts](../../packages/schema/src/defaults.ts).
- Materials are library-global, not part of `Project`, so `schemaVersion` is unchanged. A project only stores material ids, in fields that already existed:
  - wall face: `RoomVariant.faceMaterials["<wallId>:<left|right>"]` of the active variant of the room the face looks into (`faceKey`, `parseFaceKey`, `FaceSide` in [faces.ts](../../packages/schema/src/faces.ts));
  - floor: `RoomVariant.floorMaterialId` of the room's active variant;
  - ceiling section: `CeilingSection.materialId` (shared by every design of the room, like the ceiling itself; floor and wall-face materials are per design, see [rooms.md](rooms.md));
  - object or part: `Part.materialId` (applying to an object sets it on every part).
- A missing key means "none / default"; the field is deleted, never set to `undefined`.
- Dexie table `materials` (key `id`), added in database version 2 in [db.ts](../../apps/web/src/persistence/db.ts).
- A photo material references three assets in the `assets` table by content hash (see [projects-and-persistence.md](projects-and-persistence.md)): `originalAssetId` (the uploaded photo, downscaled so its long side is at most 4096 px, kept so calibration can be redone), `albedoAssetId` (the baked colour texture, WebP, sRGB) and optional `normalAssetId` (the baked relief normal map, WebP, absent when relief is 0). The albedo has the neutral-light correction applied but no scene light: nothing about the lamp the photo was taken under is in it, so the lights of the scene decide how it looks.
- `PhotoMaterialInput` in [materialStore.ts](../../apps/web/src/store/materialStore.ts): what the popup passes to `addPhotoMaterial` and `updatePhotoMaterial`.
- `useUiStore.calibration {originalAssetId, materialId?, name?}`: the open popup. UI only, never saved.
- `useMaterials {items: Record<Id, Material>, loaded, set}` in [materialStore.ts](../../apps/web/src/store/materialStore.ts).

## Code map

Calibration package (pure pixel math on RGBA buffers; no DOM, canvas or three.js), `packages/calibration`:

- [homography.ts](../../packages/calibration/src/homography.ts) - `solveHomography` (3x3 from four point pairs), `applyHomography`, `isValidQuad`, `quadAspect`, `sizeFromLine` (line over a known length to `realSize`, using the aspect of the flattened quad).
- [resample.ts](../../packages/calibration/src/resample.ts) - `flatten`: bilinear resampling of the quad into a rectangle.
- [light.ts](../../packages/calibration/src/light.ts) - `neutralGain` (eyedropper area to per-channel gain, in linear light) and `applyLight` (gain and exposure).
- [evenOut.ts](../../packages/calibration/src/evenOut.ts) - `boxBlur` (separable running sums, O(n)) and `evenOut`.
- [colour.ts](../../packages/calibration/src/colour.ts) - `adjustHueSaturation`. [seamless.ts](../../packages/calibration/src/seamless.ts) - `makeSeamless` (offset by half, cross-fade the seams, offset back). [relief.ts](../../packages/calibration/src/relief.ts) - `normalMap` (Sobel on luminance) and `shadeRelief` (the preview's fixed light).
- [pipeline.ts](../../packages/calibration/src/pipeline.ts) - `calibrate` runs the steps in the tech spec's order; `outputSize`, `PREVIEW_SIDE` (1024), `MAX_TEXTURE_SIDE` (4096). [image.ts](../../packages/calibration/src/image.ts) - `RgbaImage`, sRGB tables, `downscale`. [scale.ts](../../packages/calibration/src/scale.ts) - `textureRepeat`, `tilesAcross`.

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts), [defaults.ts](../../packages/schema/src/defaults.ts) - types, validators, factories.

Web persistence:

- [assets.ts](../../apps/web/src/persistence/assets.ts) - `putAssets` (one read-write transaction: a keys-only existence check, so stored blobs are not loaded, and one `bulkPut`) stores the photo and the baked textures; `loadAssets` reads a batch.
- [materials.ts](../../apps/web/src/persistence/materials.ts) - `listMaterials` (one bulk read, invalid rows skipped), `putMaterial`, `putMaterials`, `deleteMaterial` (variadic, one bulk transaction).
- [db.ts](../../apps/web/src/persistence/db.ts) - Dexie version 2.

Web store:

- [materialStore.ts](../../apps/web/src/store/materialStore.ts) - `loadMaterials`, `addColorMaterial`, `updateMaterial`, `renameMaterial`, `removeMaterial`, `addPhotoMaterial` and `updatePhotoMaterial` (build and validate a photo material with `materialSchema`, then write through the same queue), the per-entity selector `useMaterial(id)`, `selectMaterialIds`, and `materialColorHex(material | undefined)`, the flat colour used for swatches and as the fallback while textures load (grey `#cccccc` for photo or missing materials).

Web UI:

- [MaterialsDialog.tsx](../../apps/web/src/app/MaterialsDialog.tsx) - the dialog (default export, lazy-loaded): `MaterialRow` per material (thumbnail swatch, "Calibrate again" on photo rows), the colour add form, the photo file input (the "Choose photo…" button; the native input lies invisibly over it) and drag and drop onto the dialog. It is in the shared dialog frame ([app-shell.md](app-shell.md)), and the material rows share one column grid.
- [CalibrationDialog.tsx](../../apps/web/src/materials/CalibrationDialog.tsx) - the calibration popup (default export, lazy-loaded, `role="dialog"` named "Calibrate material", in the shared dialog frame with Reset, Cancel and Save in its footer; Close is disabled while saving); owns the draft, the worker engine, the debounced preview and Save. [PhotoView.tsx](../../apps/web/src/materials/PhotoView.tsx) (photo, four draggable and keyboard-nudgeable corner handles, draw-line and eyedropper modes), [SamplePreview.tsx](../../apps/web/src/materials/SamplePreview.tsx) (the before and after on a sample surface, tiled at the real size, with a compare slider), [CalibrationControls.tsx](../../apps/web/src/materials/CalibrationControls.tsx) (one section per row of the PRD table, plus Tiling), [calibrationDraft.ts](../../apps/web/src/materials/calibrationDraft.ts) (draft defaults, typed size parsing, size from a line).
- [photoImport.ts](../../apps/web/src/materials/photoImport.ts) - `preparePhoto`: type check, lazy HEIC conversion (`heic2any`, imported only for HEIC files), downscale to 4096 px, friendly `PhotoError`s. [uploadPhoto.ts](../../apps/web/src/materials/uploadPhoto.ts) - `uploadPhoto` prepares and stores the original. [imageCodec.ts](../../apps/web/src/materials/imageCodec.ts) and [photoCanvas.ts](../../apps/web/src/materials/photoCanvas.ts) - decode and encode helpers (OffscreenCanvas where it exists).
- [thumbnails.ts](../../apps/web/src/materials/thumbnails.ts) - `useSwatchBackground`: a 48 px thumbnail of the albedo, decoded straight to that size, with batched asset reads and a cache per asset.
- [calibrationClient.ts](../../apps/web/src/materials/calibrationClient.ts) - `createCalibrationEngine`: the page side of the worker (see [derived-state-and-workers.md](derived-state-and-workers.md)).
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - the `open-materials` button. [Shell.tsx](../../apps/web/src/app/Shell.tsx) - toggle state and `Suspense`-wrapped lazy mount.
- [bootstrap.ts](../../apps/web/src/app/bootstrap.ts) - `bootstrap` calls `loadMaterials` before opening a project. [Shell.tsx](../../apps/web/src/app/Shell.tsx) also mounts the lazy `CalibrationDialog` while `uiStore.calibration` is set.

Applying:

- [surfaceMaterials.ts](../../apps/web/src/store/surfaceMaterials.ts) - the apply actions `setFaceMaterial`, `setRoomWallsMaterial`, `setFloorMaterial`, `setCeilingMaterial`, `setObjectMaterial`, `setPartMaterial` (one `commit` each, `null` clears), and the read selectors `faceMaterialOf`, `faceHasRoom`, `floorMaterialOf`, `roomWallsMaterialOf`, `objectMaterialOf` (returns `MIXED_MATERIAL` when parts differ), `hasPaintableParts`.
- [MaterialPicker.tsx](../../apps/web/src/app/MaterialPicker.tsx) - the reusable picker. Used in `WallPanel` (per face) and `CeilingPanel` in [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx), `RoomPanel` (floor, and "All walls of this room"), `ObjectInspector` (whole object, and the part view), and `MultiSelectPanel` (all selected objects).
- [uiStore.ts](../../apps/web/src/store/uiStore.ts) - `materialsOpen`, `setMaterialsOpen`: whether the dialog is open, shared by the toolbar button and the picker's link; `calibration`, `openCalibration`, `closeCalibration`: the popup.
- 3D: [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) (`syncGroups`, `restyleGroups`, `materialGroupsInfo`), [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) (`PartMesh`), [textureCache.ts](../../apps/web/src/viewport3d/textureCache.ts) (`textureCache`: GPU textures per photo material), [partGeometry.ts](../../apps/web/src/viewport3d/partGeometry.ts) (metre UVs), and the worker path described in [derived-state-and-workers.md](derived-state-and-workers.md).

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
- The dialogs, the calibration worker and the HEIC decoder are lazy chunks and must stay out of the start-up bundle. `heic2any` is imported only when a HEIC file arrives.
- The calibration steps run in the order of the tech spec: perspective, scale (the real size sets the flattened aspect), neutral light, even out, hue and saturation, seamless, relief. Roughness is a scalar on the material and plays no part.
- 1 UV unit is 1 m on walls, floors, ceilings and on every parametric part, so `texture.repeat = 1000 / realSize` (mm) per axis gives the real size everywhere.
- The albedo never contains scene light: only the neutral-light gain and exposure the user set. Which light a render uses is decided by the scene.
- If the calibration worker crashes, fails to load or sends an unreadable message, `calibrationClient` terminates it, rejects the pending load and every pending bake, resolves running and waiting previews to null, and fails later requests at once. The popup then shows its load error ("This photo could not be opened...") or its save error ("Calibration failed..."), and Cancel, Reset and Escape work again. There is no fallback to the main thread after such a failure.
- The line tools (the "Draw a line" mode and the "Line length" field) stay disabled until the photo is decoded, because the size from a line depends on the photo's pixel size. When the photo arrives, a saved line decides the size again.
- No per-pixel work runs on the main thread. The preview and the bake run in the calibration worker (the page only draws a frame), the original is decoded at most once per bake, and the full-size pixels are released when the bake ends. The page keeps only the 1024 px display canvas.
- Textures: one batched `loadAssets` for all materials that need them, one set of GPU textures per photo material, disposed when the material is deleted or its photo or tiling changes, never recreated for a repeat change. Tiling `repeat` and `mirror` wrap that way; `stretch` clamps, so the texture is placed once at its real size.
- Assets are content addressed and shared, so calibrating again never deletes the previous albedo or normal asset (see Known gaps).
- The material's original photo is kept at its stored size (at most 4096 px) in the `assets` table, so Calibrate again re-runs the whole pipeline from it.

## Tests

- [materials.test.ts](../../packages/schema/src/materials.test.ts) - schema, factory, calibration ranges.
- [materials.test.ts](../../apps/web/src/persistence/materials.test.ts) - list, put, delete, invalid rows, the version 1 to 2 upgrade keeping data.
- [materialStore.test.ts](../../apps/web/src/store/materialStore.test.ts) - actions, photo materials (add, update, validation), storage failure, no history entries, overlapping updates, fallback colour.
- [surfaceMaterials.test.ts](../../apps/web/src/store/surfaceMaterials.test.ts) - every apply action (labels, one commit, undo, clearing, locked and mesh parts), face materials following splits and room changes, `computeDirty` for each surface, `sliceOf`.
- [faces.test.ts](../../packages/schema/src/faces.test.ts) - face keys, document round trip, the new integrity checks.
- [MaterialPicker.test.tsx](../../apps/web/src/app/MaterialPicker.test.tsx) - the picker and its use in the wall, room, ceiling, object, part and multi-selection panels.
- [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - one mesh per material id, fallback colours, disposal, restyle without touching geometry. Grouping in the worker is tested in [geometryCore.test.ts](../../apps/web/src/workers/geometryCore.test.ts), [meshCache.test.ts](../../apps/web/src/viewport3d/meshCache.test.ts) and [walls.test.ts](../../packages/geometry/src/walls.test.ts).
- [MaterialsDialog.test.tsx](../../apps/web/src/app/MaterialsDialog.test.tsx) - empty state, add, rename, roughness and colour edits, delete.
- [calibration.test.ts](../../packages/calibration/src/calibration.test.ts) - homography, flatten, scale from a line, the 60 cm tile on a 360 cm floor (6 tiles), neutral gain (the picked area ends up grey), even out, hue and saturation, seamless (opposite edges match), Sobel normal map, relief preview shading, downscale, the whole pipeline (a yellow cast removed at the picked point).
- [calibrationCore.test.ts](../../apps/web/src/workers/calibrationCore.test.ts) - the worker core with a fake codec: load, 1024 px preview, full-resolution bake, no normal map without relief, error responses. [calibrationClient.test.ts](../../apps/web/src/materials/calibrationClient.test.ts) - the engine with and without `Worker`: one preview in flight, stale answers dropped, bake, errors, a worker that crashes or sends an unreadable message, dispose.
- [photoImport.test.ts](../../apps/web/src/materials/photoImport.test.ts), [uploadPhoto.test.ts](../../apps/web/src/materials/uploadPhoto.test.ts) - accepted types, downscale to 4096 px, lazy HEIC, friendly errors, content-addressed storage.
- [CalibrationDialog.test.tsx](../../apps/web/src/materials/CalibrationDialog.test.tsx), [SamplePreview.test.tsx](../../apps/web/src/materials/SamplePreview.test.tsx), [calibrationDraft.test.ts](../../apps/web/src/materials/calibrationDraft.test.ts), [thumbnails.test.ts](../../apps/web/src/materials/thumbnails.test.ts), [MaterialsDialog.photo.test.tsx](../../apps/web/src/app/MaterialsDialog.photo.test.tsx) - the popup's states (loading, load error, controls, size errors, keyboard and pointer corners, line, eyedropper, save, calibrate again, reset, cancel, failures), line tools off until the photo is decoded, the sample surface (tiling, and every quadrant of the mirrored tile), the upload UI and Calibrate again.
- [textureCache.test.ts](../../apps/web/src/viewport3d/textureCache.test.ts) - batched loading, repeat from the real size, disposal on removal and change, fallback while loading or for a missing asset, photo groups in the level. [partGeometry.test.ts](../../apps/web/src/viewport3d/partGeometry.test.ts) - metre UVs on parts.
- [materials.spec.ts](../../e2e/materials.spec.ts) - add a colour material, reload, still listed.
- [materials-photo.spec.ts](../../e2e/materials-photo.spec.ts) - upload a generated PNG, calibrate at 60 x 60 cm, save, apply to a 360 cm floor and see 6 tiles across through the test hook (`uvSpan` times `repeat`), reload and still see it, Calibrate again at 30 cm; an unreadable file shows a message.
- [materials-apply.spec.ts](../../e2e/materials-apply.spec.ts) - apply a colour to a floor, a wall face, the ceiling, an object and a part, check the 3D material groups and colours, reload; a colour edit repaints with no geometry rebuild; undo, and a deleted material falling back to the default colour.

## Known gaps and decisions

- Decision: KTX2 is deferred. Albedo and normal are stored as WebP blobs and uploaded to the GPU at their baked size (up to 4096 px, never larger than the photo allows). TECH_SPEC's GPU size by quality level (512 to 4096, normal maps skipped at levels 1 and 2) comes with M4 and M5.
- Decision: there are no quality levels yet, so the relief normal map is always generated when relief is above 0. The popup defaults relief to 0.5; relief 0 stores no normal map.
- Decision: no AI de-lighting. Hard shadows and glare in the photo stay in the albedo; the popup tells people to shoot in even, indirect light.
- Decision: the pipeline is CPU code in a worker (a 1024 px preview and one full-size bake), not GPU shader passes. The even-out step measures brightness on a coarse grid (about 128 px on the long side) and reads it back bilinearly.
- Decision: the "Stretch" tiling clamps at the edge, so the texture is placed once at its real size; UVs are metres, not 0..1 per surface, so a texture cannot be fitted to a whole surface.
- Known gap: the second PRD acceptance check (a yellow-lit photo looks white under Day and warm under Warm) cannot be run end to end, because light presets do not exist yet (see [environment-lighting.md](environment-lighting.md)). What is tested is the cause: after the eyedropper the picked area of the baked albedo is neutral grey, with no scene light in it ([calibration.test.ts](../../packages/calibration/src/calibration.test.ts)).
- Known gap: Calibrate again leaves the previous albedo and normal assets in the `assets` table, and deleting a photo material leaves all three. Assets are content addressed and may be shared, nothing collects them yet (see [projects-and-persistence.md](projects-and-persistence.md)).
- Known gap: the eyedropper, line and corners are pointer-driven; only the corner handles have keyboard control.
- Known gap: the sample surface shows relief with one fixed light, in the preview image; the real normal map is only seen in the 3D view.
- Known gap: only the first file of several is opened per upload.
- Known gap: `preparePhoto` decodes the whole image before the 4096 px cap is applied, so a photo with extreme pixel dimensions can use a lot of memory during decoding. Decoding with a target size would bound it.
- Known gap: exterior wall faces (faces that look into no room) cannot take a material. Their picker is disabled. Faces are stored per room variant, so a face needs a room.
- Known gap: imported GLB mesh parts keep their embedded materials. Applying to an object skips them, the part picker is disabled for them, and "Imported models keep their own materials" is shown.
- Known gap: skirting, crown, door and window frames, glass, bulkheads and the top and ends of a wall use fixed colours. Only the two large faces of a wall take the face material.
- Known gap: no "apply to selected walls" for several walls at once; the wall panel handles one wall, and "All walls of this room" is the bulk route.
- Photo materials render as the flat grey fallback (`materialColorHex`) while their textures load or if an asset is missing. A colour fill draws with its colour and roughness. Swatches show the albedo thumbnail once it is decoded.
- Library items reference materials by id, because `PartTemplate` carries `materialId` (it is in `TEMPLATE_KEYS`). The material library is global, so a copy placed in the same browser keeps its look. To take materials to another browser, export the project as a `.roomplan` file.
- `.roomplan` export and import (see [projects-and-persistence.md](projects-and-persistence.md)): `library.json` holds every material the project names (part, floor, wall-face of every design, ceiling) and the materials of its library items, each whole (photo materials with `realSize`, `tiling` and all calibration settings, so Calibrate again works after import), and the zip holds their original photo, albedo and normal map. On import a material with a free id is added, one with identical content is reused, and one with the same id but different content is added under a fresh id with every reference in the imported project and items remapped; stored materials are never changed. The materials store is re-read after import. Materials nothing in the project uses are not exported.
- Decision: materials live in their own table and store, not in `library` or `Project`, so the project schema version does not change.
- Deleting a material is not blocked by use. Dangling ids are kept in the project and draw in the default colour (see Rules and invariants); they are not cleaned up.
- Applying is a project commit, so it is undoable and labelled; library edits are still not.
- No property hints were added; the dialog and the picker have no entries in the hints table (the picker takes no `hint` prop).
