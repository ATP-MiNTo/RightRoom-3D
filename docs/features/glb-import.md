# GLB import

Status: Partial. PRD: [Imported 3D models](../PRD.md#objects). Related: [objects.md](objects.md), [library.md](library.md), [viewport-3d.md](viewport-3d.md), [projects-and-persistence.md](projects-and-persistence.md).

## Purpose

The toolbar's Import GLB accepts embedded `.glb` files only; other formats get a message to convert first. A dialog shows the model's natural size in cm and lets the user type the real W, D and H. "Keep proportions" scales the other axes from the first typed value. It warns above 100,000 triangles. "Place model" stores the bytes as a content-addressed asset and creates an object with one mesh part of the typed size at the middle of the first room. The 3D view scales the model's bounds to the part size.

Differences from the PRD: the Simplify option is a disabled button, and a model is one part (TECH_SPEC expects one part per top-level node). No worker parsing and no texture compression.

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
- [glbImport.ts](../../apps/web/src/objects/glbImport.ts) - `inspectGlb` (GLTFLoader on the main thread).
- [importObject.ts](../../apps/web/src/objects/importObject.ts) - `addImported`.

Persistence:

- [assets.ts](../../apps/web/src/persistence/assets.ts) - `putAsset`, `cacheAsset`, `cachedAsset`, `loadAssets`. [load.ts](../../apps/web/src/persistence/load.ts) - `meshAssetHashes`.

Viewport:

- [glbParse.ts](../../apps/web/src/viewport3d/glbParse.ts) - parse cache and `parseGlb`. [GlbPart.tsx](../../apps/web/src/viewport3d/GlbPart.tsx) - render. [glbFit.ts](../../apps/web/src/viewport3d/glbFit.ts) - per-axis scale and centring. [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) - mesh branch. [partGeometry.ts](../../apps/web/src/viewport3d/partGeometry.ts) - mesh parts return no geometry.

Web UI:

- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - the Import GLB button.
- E2E fixture: [make-sofa-glb.mjs](../../e2e/fixtures/make-sofa-glb.mjs).

## Key flows

1. `open(file)`: extension check -> `arrayBuffer` -> `inspectGlb` -> dialog seeded with bounds in cm.
2. `edit(axis, text)`: with Keep proportions on, `scaleFromTarget(bounds, {axis: typed}, true)` fills the other fields.
3. `confirm()`: parse the three fields -> `scaleFromTarget(bounds, {w, d, h}, false)`; a `RangeError` (a model with no size on a typed axis) is shown in the dialog's `role="alert"` error line and the dialog stays open, nothing is stored -> `putAsset` (SHA-256; `db.assets.put` if new; `cacheAsset`) -> a part with `shape: mesh` of size `{x: w, y: h, z: d}` at `{0, h/2, 0}` and stretch/min rules on every axis -> `addImported` -> `commit("Import model")` -> select the object.
4. Render: `ObjectMesh` -> `PartMesh` -> `GlbPart`: `parseGlb(hash)` (`cachedAsset`, else `loadAssets(getDb(), [hash])` -> `GLTFLoader.parseAsync` -> bounds; a rejected promise is dropped from the cache so a later render retries), then `glbFit(bounds, size)`.

## Rules and invariants

- The typed size is the part size.
- Each axis is scaled to the part size independently, so proportions can change when Keep proportions is off.
- Imported parts use stretch on every axis.
- More than 100,000 triangles is a warning only.
- Every object, however it was made, has a true W x D x H that is the source of truth for fit checks.

## Tests

- [glbFit.test.ts](../../apps/web/src/viewport3d/glbFit.test.ts) - fit maths.
- [glbParse.test.ts](../../apps/web/src/viewport3d/glbParse.test.ts) - an asset only in `db.assets` is loaded and parsed; a failed parse is retried.
- [objects.test.ts](../../packages/geometry/src/objects.test.ts) - "scaleFromTarget", including the zero-extent `RangeError`.
- [ImportGlb.test.tsx](../../apps/web/src/objects/ImportGlb.test.tsx) - a flat model shows the alert and keeps the dialog open.
- [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts) - 200 x 90 x 85 cm exact after typing; resized and rotated sofa stays in its footprint; Keep proportions.

## Known gaps and decisions

- Parsing runs on the main thread (TECH_SPEC says worker).
- Simplify is a disabled button; the PRD asks for the option.
- One mesh part per model. No KTX2 or texture compression.
- The parsed cache in `glbParse.ts` is never evicted, and each part clones the scene.
- Placement is at a point inside the first room only (its centre when that is inside). `addImported` needs at least one room; the point is always inside it (`interiorPoint`, so L-shaped rooms work).
- `projectHasRoom` in `ImportGlb.tsx` is unused.
- A library GLB item may lack bytes in another project (see [library.md](library.md)).
