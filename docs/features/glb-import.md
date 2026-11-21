# GLB import

Status: Partial. PRD: [Imported 3D models](../PRD.md#objects). Related: [objects.md](objects.md), [library.md](library.md), [maker.md](maker.md), [viewport-3d.md](viewport-3d.md), [projects-and-persistence.md](projects-and-persistence.md).

## Purpose

The toolbar's Import GLB accepts embedded `.glb` files only; other formats get a message to convert first. Draco and Meshopt compressed models load like any other. A model that requires some other extension we cannot decode (for example KHR_texture_basisu) is refused with a message naming it. A dialog shows the model's natural size in cm and lets the user type the real W, D and H. "Keep proportions" scales the other axes from the first typed value. It warns above 100,000 triangles. "Place model" stores the bytes as a content-addressed asset and creates an object with one mesh part of the typed size at the middle of the first room. The 3D view scales the model's bounds to the part size.

Differences from the PRD: the Simplify option is a disabled button, and a model is one part (TECH_SPEC expects one part per top-level node). No worker parsing of the model itself (Draco geometry is decoded in Draco's own workers) and no texture compression.

The 3D maker (see [maker.md](maker.md)) writes GLBs too: its bake is stored with `putAsset` and drawn through the same mesh-part path, so a maker item renders, fits and links like an imported model. It does not use the import dialog or `loadGltf` for writing.

## Data model

- `PartShape` variant `mesh {assetId, size}` in [types.ts](../../packages/schema/src/types.ts) and [zod.ts](../../packages/schema/src/zod.ts). `Asset` in types.ts is unused.
- `AssetRow {hash, mime, bytes, data}` in [db.ts](../../apps/web/src/persistence/db.ts).
- `GlbInfo {bounds, triangles}` and `TRIANGLE_LIMIT` (100,000) in [glbImport.ts](../../apps/web/src/objects/glbImport.ts).
- `SizeMetres`, `Target` in [glbScale.ts](../../packages/geometry/src/glbScale.ts); `ModelBounds`, `GlbFit` in [glbFit.ts](../../apps/web/src/viewport3d/glbFit.ts).

## Code map

Geometry:

- [glbScale.ts](../../packages/geometry/src/glbScale.ts) - `scaleFromTarget`: typed values win; one typed axis with proportions scales the rest; throws a `RangeError` naming the axis (width, depth or height) when a typed axis has zero extent.

Web objects:

- [ImportGlb.tsx](../../apps/web/src/objects/ImportGlb.tsx) - dialog: `open`, `edit`, `confirm`, heavy-model warning, disabled Simplify.
- [glbImport.ts](../../apps/web/src/objects/glbImport.ts) - `inspectGlb` (`loadGltf` on the main thread).
- [importObject.ts](../../apps/web/src/objects/importObject.ts) - `addImported`.

Persistence:

- [assets.ts](../../apps/web/src/persistence/assets.ts) - `putAsset`, `cacheAsset`, `cachedAsset`, `loadAssets`. [load.ts](../../apps/web/src/persistence/load.ts) - `meshAssetHashes`.

Viewport:

- [gltfLoader.ts](../../apps/web/src/viewport3d/gltfLoader.ts) - `loadGltf`: the one shared `GLTFLoader`, with one shared `DRACOLoader` and `MeshoptDecoder`, all imported on first use; `assertDecodable` refuses a required extension we cannot decode. Used by `inspectGlb` and `parseGlb`.
- [glbParse.ts](../../apps/web/src/viewport3d/glbParse.ts) - parse cache and `parseGlb`. [GlbPart.tsx](../../apps/web/src/viewport3d/GlbPart.tsx) - render. [glbFit.ts](../../apps/web/src/viewport3d/glbFit.ts) - per-axis scale and centring. [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) - mesh branch. [partGeometry.ts](../../apps/web/src/viewport3d/partGeometry.ts) - mesh parts return no geometry.

Web UI:

- [ObjectMenu.tsx](../../apps/web/src/app/ObjectMenu.tsx) - the Import GLB item of the Object menu (`import-glb`), which clicks the hidden file input (`import-glb-input`) that `ImportGlb` keeps mounted outside the menu panel.
- E2E fixtures: [make-sofa-glb.mjs](../../e2e/fixtures/make-sofa-glb.mjs), [make-compressed-glbs.mjs](../../e2e/fixtures/make-compressed-glbs.mjs) (Draco and Meshopt copies of the sofa).

## Key flows

1. `open(file)`: extension check -> `arrayBuffer` -> `inspectGlb` -> dialog seeded with bounds in cm. A read failure, including an undecodable required extension, shows "Could not read that model: ..." in the message banner (the dialog opens only after a successful read).
2. `edit(axis, text)`: with Keep proportions on, `scaleFromTarget(bounds, {axis: typed}, true)` fills the other fields.
3. `confirm()`: parse the three fields -> `scaleFromTarget(bounds, {w, d, h}, false)`; a `RangeError` (a model with no size on a typed axis) is shown in the dialog's `role="alert"` error line and the dialog stays open, nothing is stored -> `putAsset` (SHA-256; `db.assets.put` if new; `cacheAsset`) -> a part with `shape: mesh` of size `{x: w, y: h, z: d}` at `{0, h/2, 0}` and stretch/min rules on every axis -> `addImported` -> `commit("Import model")` -> select the object.
4. Render: `ObjectMesh` -> `PartMesh` -> `GlbPart`: `parseGlb(hash)` (`cachedAsset`, else `loadAssets(getDb(), [hash])` -> `loadGltf` -> bounds; a rejected promise is dropped from the cache so a later render retries), then `glbFit(bounds, size)`.

## Rules and invariants

- The typed size is the part size.
- Each axis is scaled to the part size independently, so proportions can change when Keep proportions is off.
- Imported parts use stretch on every axis.
- More than 100,000 triangles is a warning only.
- Draco decoder files come from the app's own origin: Vite copies `draco_wasm_wrapper.js` and `draco_decoder.wasm` from `three/examples/jsm/libs/draco/gltf/` (`?url` imports inside `loadGltf`), and `DRACOLoader.setDecoderPath({js, wasm})` points at them. No CDN. Nothing from the decoders is in the entry chunk, so the bundle gate is unaffected. Importing `DRACOLoader` also makes Vite emit three's unused default decoder files into `dist/assets`; they are never requested.
- There is exactly one `DRACOLoader` (it spawns up to four workers) and one `GLTFLoader`; a failed setup is not cached, so the next call retries.
- Every object, however it was made, has a true W x D x H that is the source of truth for fit checks.

## Tests

- [glbFit.test.ts](../../apps/web/src/viewport3d/glbFit.test.ts) - fit maths.
- [glbParse.test.ts](../../apps/web/src/viewport3d/glbParse.test.ts) - an asset only in `db.assets` is loaded and parsed (with `loadGltf` mocked); a failed parse is retried.
- [gltfLoader.test.ts](../../apps/web/src/viewport3d/gltfLoader.test.ts) - one shared GLTFLoader and DRACOLoader, the meshopt decoder is set and awaited, decoder URLs are local, an undecodable required extension is named.
- [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts) also imports the Draco and Meshopt fixtures end to end and checks the message for an undecodable extension.
- [objects.test.ts](../../packages/geometry/src/objects.test.ts) - "scaleFromTarget", including the zero-extent `RangeError`.
- [ImportGlb.test.tsx](../../apps/web/src/objects/ImportGlb.test.tsx) - a flat model shows the alert and keeps the dialog open.
- [maker.spec.ts](../../e2e/maker.spec.ts) - a baked maker GLB renders at the bounds of the result.
- [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts) - 200 x 90 x 85 cm exact after typing; resized and rotated sofa stays in its footprint; Keep proportions.

## Known gaps and decisions

- Parsing runs on the main thread (TECH_SPEC says worker).
- Simplify is a disabled button; the PRD asks for the option.
- One mesh part per model. No KTX2 or texture compression (a model that requires KHR_texture_basisu is refused).
- The parsed cache in `glbParse.ts` is never evicted, and each part clones the scene.
- Placement is at a point inside the first room only (its centre when that is inside). `addImported` needs at least one room; the point is always inside it (`interiorPoint`, so L-shaped rooms work).
- `projectHasRoom` in `ImportGlb.tsx` is unused.
- A maker item's GLB is metres and re-centred (bottom centre at the origin), so `glbFit` scales it by about 1.
- A library GLB item may lack bytes in another project (see [library.md](library.md)).
- A `.roomplan` export carries every GLB the project's mesh parts and its library items name, stored unchanged (no second compression) as `assets/<sha256>.glb`; import checks each file's hash before storing it (see [projects-and-persistence.md](projects-and-persistence.md)).
