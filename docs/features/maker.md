# 3D maker

Status: Built. PRD: [Custom item library](../PRD.md#objects). Related: [library.md](library.md), [glb-import.md](glb-import.md), [objects.md](objects.md), [app-shell.md](app-shell.md), [viewport-3d.md](viewport-3d.md), [units-and-length-input.md](units-and-length-input.md).

## Purpose

A small modelling view for making a library item without leaving the app. The Library panel's "Open 3D maker" button replaces the work area with the maker; "Back to design" returns. In the maker the user adds boxes, cylinders and spheres, sizes, moves, turns and colours each one, and marks any shape as Subtract to cut it out of the shapes above it (holes and recesses). "Save to library" asks for a name, bakes the result and stores it as a library item, which is then placed like any other item. A row made this way has an "Edit in 3D maker" button that reopens its shapes.

The PRD does not describe the maker. It is an addition. The shapes are primitives only: no sketches, no extrusion, no bevels, no textures.

## Data model

- `MakerShape`, `MakerKind` and `MakerSource {version: 1, shapes}` in [types.ts](../../packages/schema/src/types.ts); `makerShapeSchema`, `makerSourceSchema` and `MAKER_MAX_SHAPES` (100) in [zod.ts](../../packages/schema/src/zod.ts). `LibraryItem.maker` is optional and there is no schema version bump: older items parse unchanged.
- A shape is `{id, kind, position, rotation, color, operation}` plus `size` (box, a `Vec3`), `radius` and `height` (cylinder, standing along y) or `radius` (sphere). Position is the shape's centre, in integer mm, y up, the floor at y = 0. Rotation is `Rot3` degrees, applied in three.js XYZ order. Sizes and radii are integers of at least 1. `color` is `#rrggbb`. `operation` is `add` or `subtract`.
- Shapes apply in list order: each `subtract` cuts from the union of everything above it, and a subtract with nothing above it does nothing.
- The saved item has one `mesh` part whose `assetId` is the SHA-256 of a baked GLB in the `assets` table, sized to the result's bounds (so `dims` and the part size agree). `maker.shapes` is kept next to it only so the item can be edited again.
- Non-persisted state: `useAppView {view: 'design' | 'maker', itemId}` in [appViewStore.ts](../../apps/web/src/app/appViewStore.ts), and `useMaker` in [makerStore.ts](../../apps/web/src/maker/makerStore.ts) (shapes, selection, the item being edited, the saved baseline, `past` and `future` snapshots, and the last preview `result`). Neither touches the project or its history.

## Code map

Schema and geometry (pure):

- [maker.ts](../../packages/geometry/src/maker.ts) - `shapeMatrix` (position and XYZ rotation as a column-major 4x4, mm), `newMakerShape` (new shapes sit on the floor at the origin), `shapeHeight`, `boundsOfPositions`, `isEmptyResult`, `recentreOffset`, `bakedDims`, `MAKER_SEGMENTS` (32), the stock colours.

Web, all in the lazy maker chunk except the first two:

- [appViewStore.ts](../../apps/web/src/app/appViewStore.ts) - `useAppView`, `registerMakerKeys`, `currentMakerKeys`. [Shell.tsx](../../apps/web/src/app/Shell.tsx) renders the lazy `MakerView` instead of `PaneGrid` while the view is `maker`. [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) `handleKey` hands keys to the registered maker handler in that view.
- [LibraryPanel.tsx](../../apps/web/src/objects/library/LibraryPanel.tsx) - the `maker-open` header button and the `library-edit-<name>` row button (only when the item has a `maker` source).
- [MakerView.tsx](../../apps/web/src/maker/MakerView.tsx) - toolbar, shape list, properties panel, result line, name dialog, `makerKeyHandler`. Default export, lazy. Its toolbar, shape rows (icon buttons to move and delete) and fields follow UI rules in [app-shell.md](app-shell.md).
- [MakerPreview.tsx](../../apps/web/src/maker/MakerPreview.tsx) - the only canvas while the maker is open: OrbitControls, a floor grid, the solved result, and the selected shape as a translucent outline with edges. It rebuilds the result `PREVIEW_DEBOUNCE_MS` (100 ms) after the last edit.
- [makerStore.ts](../../apps/web/src/maker/makerStore.ts) - add, update, delete, duplicate, reorder, undo and redo, `makerDirty`.
- [csg.ts](../../apps/web/src/maker/csg.ts) - `loadManifold` and `solveShapes`: the boolean solver, on the main thread.
- [meshBuild.ts](../../apps/web/src/maker/meshBuild.ts) - `buildSolidGroup`: one flat-shaded mesh and one material per colour; the mm to metres conversion.
- [bake.ts](../../apps/web/src/maker/bake.ts) - `bakeShapes`: re-centre, export a binary GLB with `GLTFExporter`.
- [saveMaker.ts](../../apps/web/src/maker/saveMaker.ts) - `saveToLibrary` (stores through `storeLibraryItem` in [libraryOps.ts](../../apps/web/src/objects/library/libraryOps.ts)).

## Key flows

1. Open: "Open 3D maker" -> `useAppView.openMaker()`; `Shell` unmounts the panes (and so the design `Viewport`) and mounts `MakerView`, which `load`s the item's shapes into `useMaker` (an empty list for a new shape). "Edit in 3D maker" does the same with the item id.
2. Edit: every change goes through a `useMaker` action, which pushes the old shape list on `past`. Fields commit on Enter or blur through `LengthField` (typed lengths via `tryParseLength`, shown through `formatLengthValue` and `formatLength`) and `NumberField` (degrees). A run of colour-picker changes on one shape is a single undo step.
3. Preview: `MakerPreview` debounces the shape list by 100 ms, then `solveShapes`: each shape becomes a Manifold primitive (cube, sphere, cylinder turned to stand along y) with its own original id, is placed by `shapeMatrix`, and is unioned or subtracted in list order. The result's triangles are grouped by the original id back to a colour. `buildSolidGroup` converts to metres and the canvas shows the group. The size of the result goes to `useMaker.result` and the result line.
4. Save: "Save to library" -> name dialog (the item's current name is the default when editing) -> `saveToLibrary(name)`: `bakeShapes` (solve, `recentreOffset` so the origin is the bottom centre of the footprint, `GLTFExporter` binary) -> an empty result is refused with a message and nothing is stored -> `putAsset` (SHA-256) -> the item (same id, category, tags and `createdAt` when editing) with `dims` from `bakedDims`, one mesh part at `{0, h/2, 0}` with stretch rules, and `maker` -> `storeLibraryItem` (draws and stores a top-down thumbnail of the one mesh part, its bounding rectangle, then `putLibraryItem`, which deletes the edited item's old thumbnail when unused, and `useLibrary.upsert`; see [library.md](library.md)) -> `propagateLibraryItem` when editing -> `markSaved`, a notice "Saved <name> to the library." in the message banner, and `closeMaker()`.
5. Back to design: if `makerDirty()` it asks first (`askConfirm`, see [desktop-app.md](desktop-app.md)); then `closeMaker()`. The design view mounts again with the project exactly as it was.
6. Place: the saved item is an ordinary mesh-part library item, so `placeLibraryItem`, linked copies, the plan footprint (bounding rectangle of a mesh part), collision and the part signature are unchanged. After an edit, `propagateLibraryItem` sees the new asset id and size in the signature and rewrites the linked copies in one commit.

## Rules and invariants

- Lengths are integer mm in the store, the schema and the CSG. They become metres only in `buildSolidGroup` (`toMetres`), at the three.js boundary.
- The maker never commits to the project and never touches its history. While the maker is open the global `handleKey` ignores every design shortcut and passes keys to the maker's handler: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y and Delete. Typing in a field is still left to the field. There is one global key listener, the existing `installShortcuts`.
- The design toolbar is not rendered while the maker is open (`Shell`); only the maker's own toolbar, with Back to design, shows, together with the footer.
- Only one WebGL canvas exists at a time: the design `Viewport` is unmounted while the maker is open.
- Faces cut by a subtract shape take that shape's colour. Switching a shape to Subtract recolours it from a stock colour to red (and back); a colour the user picked is kept.
- Undo and redo hold immutable snapshots, at most 200. A new edit drops the redo branch. Selection is not undoable. Loading an item clears both stacks.
- At most 100 shapes (`MAKER_MAX_SHAPES`); the add and duplicate buttons are disabled at the limit and the schema rejects more.
- A saved result is never empty: no triangles, or no extent of at least 0.5 mm on some axis, is refused (`isEmptyResult`).
- The GLB holds one material per colour. The saved item always has exactly one mesh part.
- manifold-3d (3.5.4, pinned) is loaded on first use from the maker chunk, and its wasm comes from the app's own origin through a Vite `?url` import. No CDN. Nothing from it is in the entry chunk. Every Manifold object made in `solveShapes` is deleted.
- Cylinders and spheres use 32 segments. Spheres are Manifold's geodesic spheres, so 32 is rounded to a multiple of four.

## Tests

- [schema.test.ts](../../packages/schema/src/schema.test.ts) - "library item maker source": round trip, old items, bad shapes, the 100-shape cap.
- [maker.test.ts](../../packages/geometry/src/maker.test.ts) - shape matrix and rotation order, new shapes on the floor, bounds, re-centring, dimensions, empty detection.
- [makerStore.test.ts](../../apps/web/src/maker/makerStore.test.ts) - add, edit, delete, duplicate, reorder, undo and redo, coalescing, the shape cap, the 200 snapshot cap, unsaved-change tracking.
- [csg.test.ts](../../apps/web/src/maker/csg.test.ts) - real Manifold under Node: union bounds, a hole, a recess, a coplanar cut, rotation, spheres and cylinders, emptiness, colours of cut faces.
- [MakerView.test.tsx](../../apps/web/src/maker/MakerView.test.tsx) - toolbar, list, fields, undo and redo including the keys, Back and its confirmation, naming and saving, a refused save (r3f and drei mocked).
- [LibraryPanel.test.tsx](../../apps/web/src/objects/library/LibraryPanel.test.tsx) - the open and edit buttons, and the confirmation before an update drops the maker source. [Shell.test.tsx](../../apps/web/src/app/Shell.test.tsx) - the panes and the design toolbar are gone while the maker is open.
- [maker.spec.ts](../../e2e/maker.spec.ts) - build an 800 x 400 x 800 stool with a cylinder subtracted, confirm on Back, save, place it and check the rendered box, edit and watch a linked copy follow, no confirm when nothing changed, and an empty result is refused.

## Known gaps and decisions

- The preview and the bake run on the main thread. Each rebuild is debounced; a model of many shapes can stall the page briefly.
- "Update library item from this object" on a placed copy writes an item without `maker`: the object's parts are the only source then, so the item can no longer be edited in the maker. `LibraryActions` asks first (`DROP_MAKER_MESSAGE`, via `askConfirm`) for an item that has a `maker` source; Cancel changes nothing.
- The item's category is `furniture` for a new item and is kept when editing; there is no field for it in the maker. Names are not checked for duplicates.
- Shapes have no names, only their kind and place in the list. Spheres are not stretchable into ellipsoids; use a rotated box or a cylinder.
- No snapping, no mirror, no grouping and no import of other library items into the maker.
- Flat shading everywhere, including spheres. The library thumbnail is a top-down footprint (the bounding rectangle of the baked part), not a render of the shape.
