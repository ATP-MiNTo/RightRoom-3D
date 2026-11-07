# 3D viewport

Status: Partial. PRD: [Lighting](../PRD.md#lighting), [Room builder](../PRD.md#room-builder), [Textures and calibration](../PRD.md#textures-and-calibration). Related: [app-theme.md](app-theme.md), [environment-lighting.md](environment-lighting.md), [derived-state-and-workers.md](derived-state-and-workers.md), [objects.md](objects.md), [glb-import.md](glb-import.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md).

## Purpose

The 3D pane is lazy-loaded by the shell. It renders the level as one mesh per surface type (walls, trim, glass, floors, ceilings, bulkheads, door swings) plus every visible object's parts, with orbit controls and on-demand rendering (`frameloop="demand"`). The camera frames the plan when a project loads. Object drags show a transient preview position. Lights and tone mapping are described in [environment-lighting.md](environment-lighting.md).

Not built (PRD): textures and the material library, walk and top-down cameras, render quality levels, compare overlay, ceiling height gauge. Surfaces use fixed colours. The canvas background follows the app theme (see [app-theme.md](app-theme.md)).

## Data model

- No persisted 3D settings except one per-device preference: `doorSwings` in [uiStore.ts](../../apps/web/src/store/uiStore.ts) (`rp.doorSwings` in `localStorage`, on by default), whether the door swing areas show. Camera and view state are not saved.
- The canvas background colour comes from `VIEWPORT_BG[selectTheme(s)]` in [theme.ts](../../apps/web/src/store/theme.ts), read from `themePref` and `systemDark` in [uiStore.ts](../../apps/web/src/store/uiStore.ts). Surfaces and lights do not depend on the theme.
- Surface colours and material options are constants in `SURFACES` in [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx).
- `Part.materialId` only picks one of two hard-coded colours in [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx). There is no `Material` type.
- `useSceneVersion {version, lastMeshUpdateMs}` in [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts); the `meshCache` singleton in [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts); the `objectGroups` map in ObjectMesh.tsx.

## Code map

Web viewport:

- [Viewport.tsx](../../apps/web/src/viewport3d/Viewport.tsx) - `Viewport` (Canvas props; takes a `redrawKey` string prop), `Scene`, `CameraFit`, `Background` (theme-dependent clear colour; it calls `invalidate` when the colour changes because rendering is on demand), `LayoutRedraw` (takes the `redrawKey` prop and invalidates the on-demand canvas whenever it changes; the viewport does not import the layout store, see [layout.md](layout.md)).
- [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) - `createSurfaces`, `setGeometry`, the swap effect, `useSwingVisibility`, disposal.
- `ViewportModule` in [Shell.tsx](../../apps/web/src/app/Shell.tsx) - the "Door swings" toggle button over the pane; see [openings.md](openings.md).
- [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) - `ObjectMesh`, `PartMesh`: position, yaw, mirror scale, part rotation and colour.
- [partGeometry.ts](../../apps/web/src/viewport3d/partGeometry.ts) - `partGeometry` for box, cylinder, L-shape (outline from `shapeFootprint`) and wedge.
- [GlbPart.tsx](../../apps/web/src/viewport3d/GlbPart.tsx), [glbParse.ts](../../apps/web/src/viewport3d/glbParse.ts), [glbFit.ts](../../apps/web/src/viewport3d/glbFit.ts) - imported models.
- [cameraRig.ts](../../apps/web/src/viewport3d/cameraRig.ts) - `frameCamera`.
- [objectTransform.ts](../../apps/web/src/viewport3d/objectTransform.ts) - `objectEuler`, `objectMatrix`, `mirrorScale`. `ObjectMesh` uses `objectEuler`; `objectMatrix` is used only by tests.
- [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts), [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts) - worker client and cache; see [derived-state-and-workers.md](derived-state-and-workers.md).

Web UI:

- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - lazy import and loading fallback. [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `objectBox`, `sceneVersion`, `lastMeshUpdateMs` (E2E builds only).

Geometry:

- [mesh.ts](../../packages/geometry/src/mesh.ts) - `MeshBuilder` and `MeshData` in metres.

## Key flows

1. `Shell` lazy-loads `Viewport`. `Viewport` calls `startGeometry` in an effect. `Scene` renders `CameraFit`, `Lights`, `LevelGeometry` and one `ObjectMesh` per object id.
2. `LevelGeometry` subscribes to `useSceneVersion`. The swap effect takes `meshCache.merged(kind)`, converts it with `toGeometry`, calls `setGeometry` (disposing the old buffers) and then `invalidate`.
3. `ObjectMesh`: the group position comes from the drag preview or the object; the rotation is `Euler(tilt, swivel, pivot, 'YXZ')` in radians, so the swivel turns about the world vertical after the lean, and a mirrored object negates its pivot; an inner group carries the mirror scale; `PartMesh` memoises `partGeometry` on the JSON of the shape; mesh parts render through `GlbPart`.
4. Camera: `onCreated` and each project load call `frameCamera` (uses the node extent). The initial `OrbitControls` target is overwritten.

## Rules and invariants

- 1 unit = 1 m at the three.js boundary, through `toMetres`.
- World mapping: plan (x, y) -> (x, 0, z); object y is height; yaw about +y, the same convention as `footprintOBB` in collision.
- `frameloop="demand"`: every visual change must call `invalidate` (the level swap, `ObjectMesh`, `GlbPart`).
- One mesh per surface material for the whole level. Dispose old geometry when swapping.
- Floors and bulkheads are double-sided so they read as solid from below.
- The door swing surface is translucent (opacity 0.25) with `depthWrite` off and sits 2 mm above the floor. The toggle only changes its `visible` flag and requests a frame; it never rebuilds geometry.

## Tests

- [Viewport.test.tsx](../../apps/web/src/viewport3d/Viewport.test.tsx) - with react-three-fiber mocked: demand frameloop, and one `invalidate` per `redrawKey` change.
- [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - level surface materials, the door swing surface, and its visibility following the toggle.
- [glbFit.test.ts](../../apps/web/src/viewport3d/glbFit.test.ts), [objectTransform.test.ts](../../apps/web/src/viewport3d/objectTransform.test.ts), [partGeometry.test.ts](../../apps/web/src/viewport3d/partGeometry.test.ts).
- [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts) - 3D render and geometry report. [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts) - `objectBox`. [wall-latency.spec.ts](../../e2e/wall-latency.spec.ts) - `lastMeshUpdateMs`.

## Known gaps and decisions

- No textures or material library; surfaces are fixed colours.
- No walk or top-down camera, no camera switch animation, no quality levels, no adaptive frame guard, no pixel-ratio control.
- No ceiling height gauge.
- `objectMatrix` is used only by tests; it mirrors the steps `ObjectMesh` takes.
- No compare overlay (variants are not built).
