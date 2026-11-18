# 3D viewport

Status: Partial. PRD: [Lighting](../PRD.md#lighting), [Room builder](../PRD.md#room-builder), [Textures and calibration](../PRD.md#textures-and-calibration). Related: [app-theme.md](app-theme.md), [environment-lighting.md](environment-lighting.md), [derived-state-and-workers.md](derived-state-and-workers.md), [objects.md](objects.md), [glb-import.md](glb-import.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md).

## Purpose

The 3D pane is lazy-loaded by the shell. It renders the level as one mesh per surface type (walls, trim, glass, floors, ceilings, bulkheads, door swings) plus every visible object's parts, with orbit controls and on-demand rendering (`frameloop="demand"`). The camera frames the plan when a project loads. Object drags show a transient preview position. An object can be moved in this view: a double-click arms it, a drag moves it over the floor and a Shift-drag changes its height. Lamps, the sun and moon, shadows, the quality level and tone mapping are described in [environment-lighting.md](environment-lighting.md). The `ViewportModule` also carries the time, date and mood overlay.

Not built (PRD): textures and the material library, walk and top-down cameras, ambient occlusion, compare overlay, ceiling height gauge. Surfaces use fixed colours. The canvas background follows the app theme (see [app-theme.md](app-theme.md)).

## Data model

- No persisted 3D settings except one per-device preference: `doorSwings` in [uiStore.ts](../../apps/web/src/store/uiStore.ts) (`rp.doorSwings` in `localStorage`, on by default), whether the door swing areas show. Camera and view state are not saved.
- The canvas background colour comes from `VIEWPORT_BG[selectTheme(s)]` in [theme.ts](../../apps/web/src/store/theme.ts), read from `themePref` and `systemDark` in [uiStore.ts](../../apps/web/src/store/uiStore.ts). Surfaces and lights do not depend on the theme. The pixel ratio comes from the per-device quality level (`rp.quality`).
- Surface colours and material options are constants in `SURFACES` in [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx).
- `Part.materialId` only picks one of two hard-coded colours in [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx). There is no `Material` type.
- `useSceneVersion {version, lastMeshUpdateMs}` in [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts); the `meshCache` singleton in [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts); the `objectGroups` map in ObjectMesh.tsx.

## Code map

Web viewport:

- [Viewport.tsx](../../apps/web/src/viewport3d/Viewport.tsx) - `Viewport` (Canvas props; takes a `redrawKey` string prop), `Scene`, `CameraFit`, `Background` (theme-dependent clear colour; it calls `invalidate` when the colour changes because rendering is on demand), `LayoutRedraw` (takes the `redrawKey` prop and invalidates the on-demand canvas whenever it changes; the viewport does not import the layout store, see [layout.md](layout.md)).
- [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) - `createSurfaces`, `setGeometry`, the swap effect, `useSwingVisibility`, disposal.
- `ViewportModule` in [Shell.tsx](../../apps/web/src/app/Shell.tsx) - the "Door swings" toggle button over the pane; see [openings.md](openings.md).
- [Lights.tsx](../../apps/web/src/viewport3d/Lights.tsx), [LampMesh.tsx](../../apps/web/src/viewport3d/LampMesh.tsx), [lightApply.ts](../../apps/web/src/viewport3d/lightApply.ts) - the scene's lights; see [environment-lighting.md](environment-lighting.md).
- [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) - `ObjectMesh`, `PartMesh`, `Outline`: position, orientation, mirror scale, part rotation and colour; the selection highlight.
- [MoveObject3d.tsx](../../apps/web/src/viewport3d/MoveObject3d.tsx) - `MoveObject3d` (inside the Canvas, renders nothing; listens on the canvas element) and `objectClientPoint` (E2E only). [moveMath.ts](../../apps/web/src/viewport3d/moveMath.ts) - pure `rayToFloor`, `elevationFromRay`, `pickObject`. [highlight.ts](../../apps/web/src/viewport3d/highlight.ts) - `highlightOf`. [move3d.ts](../../apps/web/src/store/move3d.ts) - the Escape hook (`escapeMove3d`).
- [partGeometry.ts](../../apps/web/src/viewport3d/partGeometry.ts) - `partGeometry` for box, cylinder, L-shape (outline from `shapeFootprint`) and wedge.
- [GlbPart.tsx](../../apps/web/src/viewport3d/GlbPart.tsx), [glbParse.ts](../../apps/web/src/viewport3d/glbParse.ts), [glbFit.ts](../../apps/web/src/viewport3d/glbFit.ts) - imported models.
- [cameraRig.ts](../../apps/web/src/viewport3d/cameraRig.ts) - `frameCamera`.
- [objectTransform.ts](../../apps/web/src/viewport3d/objectTransform.ts) - `objectEuler`, `objectMatrix`, `mirrorScale`. `ObjectMesh` uses `objectEuler`; `objectMatrix` is used only by tests.
- [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts), [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts) - worker client and cache; see [derived-state-and-workers.md](derived-state-and-workers.md).

Web UI:

- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - lazy import and loading fallback. [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `objectBox`, `objectClientPoint`, `sceneVersion`, `lastMeshUpdateMs` (E2E builds only). The `ViewportModule` also shows the move hint.

Geometry:

- [mesh.ts](../../packages/geometry/src/mesh.ts) - `MeshBuilder` and `MeshData` in metres.

## Key flows

1. `Shell` lazy-loads `Viewport`. `Viewport` calls `startGeometry` in an effect. `Scene` renders `CameraFit`, `Lights`, `LevelGeometry` and one `ObjectMesh` per object id.
2. `LevelGeometry` subscribes to `useSceneVersion`. The swap effect takes `meshCache.merged(kind)`, converts it with `toGeometry`, calls `setGeometry` (disposing the old buffers) and then `invalidate`.
3. `ObjectMesh`: the group position comes from the drag preview or the object; the rotation is `Euler(tilt, swivel, pivot, 'YXZ')` in radians, so the swivel turns about the world vertical after the lean, and a mirrored object negates its pivot; an inner group carries the mirror scale; `PartMesh` memoises `partGeometry` on the JSON of the shape; mesh parts render through `GlbPart`.
4. Camera: `onCreated` and each project load call `frameCamera` (uses the node extent). The initial `OrbitControls` target is overwritten.
5. Move an object in 3D (Select tool only): a double-click raycasts against `objectGroups` and calls `armObject` (a member of a group arms the group, as a plan click selects it). Arming selects the object and shows the hint "Drag to move, Shift-drag for height, Esc to stop"; the object gets a stronger highlight than a plain selection. A capture-phase `pointerdown` on the canvas that hits the armed object (or a member of the armed group) sets `controls.enabled = false` so the orbit does not start, and a locked object shows "This object is locked" and leaves the orbit alone. After 4 px the drag begins `beginDrag` with the pointer's floor point: the ray meets the horizontal plane at the object's elevation (`rayToFloor`, world z is plan y), and each move calls `controller.move(mm, alt)`. With Shift held at the press, moves intersect the vertical plane through the grab point that faces the camera (`elevationFromRay`) and call `controller.move(startMm, alt, elevation)`. Release commits once (`controller.end()`) and re-enables the orbit. Escape abandons the drag (the orbit comes back, nothing is stored); a second Escape disarms. Selecting anything else, or choosing a tool, disarms.
6. Highlight: `ObjectMesh` subscribes to `highlightOf(ui, id, groupId)` (0 plain, 1 selected or in a selected group, 2 armed). Primitive parts get an emissive tint and every highlighted object a line box (`Outline`) that ignores raycasts.

## Rules and invariants

- 1 unit = 1 m at the three.js boundary, through `toMetres`.
- World mapping: plan (x, y) -> (x, 0, z); object y is height; yaw about +y, the same convention as `footprintOBB` in collision.
- `frameloop="demand"`: every visual change must call `invalidate` (the level swap, `ObjectMesh`, `GlbPart`).
- One mesh per surface material for the whole level. Dispose old geometry when swapping.
- Floors and bulkheads are double-sided so they read as solid from below.
- Shadow flags: walls, trim, ceilings, bulkheads and every object part cast; glass and door swings neither cast nor receive; floors receive only. `createSurfaces` sets them per surface.
- The door swing surface is translucent (opacity 0.25) with `depthWrite` off and sits 2 mm above the floor. The toggle only changes its `visible` flag and requests a frame; it never rebuilds geometry.

## Tests

- [Viewport.test.tsx](../../apps/web/src/viewport3d/Viewport.test.tsx) - with react-three-fiber mocked: demand frameloop, and one `invalidate` per `redrawKey` change.
- [MoveObject3d.test.tsx](../../apps/web/src/viewport3d/MoveObject3d.test.tsx) - with react-three-fiber mocked and a real camera and raycaster: arming by double-click, disarming, orbit switched off only on the armed object, floor and Shift drags, Escape, a locked object. [moveMath.test.ts](../../apps/web/src/viewport3d/moveMath.test.ts), [highlight.test.ts](../../apps/web/src/viewport3d/highlight.test.ts).
- [move-3d.spec.ts](../../e2e/move-3d.spec.ts) - double-click, drag, Shift-drag and Escape in the real 3D pane.
- [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - level surface materials, shadow flags, the door swing surface, and its visibility following the toggle. [lightApply.test.ts](../../apps/web/src/viewport3d/lightApply.test.ts) - the writes into three.js lights.
- [glbFit.test.ts](../../apps/web/src/viewport3d/glbFit.test.ts), [objectTransform.test.ts](../../apps/web/src/viewport3d/objectTransform.test.ts), [partGeometry.test.ts](../../apps/web/src/viewport3d/partGeometry.test.ts).
- [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts) - 3D render and geometry report. [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts) - `objectBox`. [wall-latency.spec.ts](../../e2e/wall-latency.spec.ts) - `lastMeshUpdateMs`.

## Known gaps and decisions

- The `Viewport` is unmounted while the 3D maker is open, so only one WebGL canvas exists; the maker has its own preview canvas (see [maker.md](maker.md)).
- No textures or material library; surfaces are fixed colours.
- No walk or top-down camera, no camera switch animation, no adaptive frame guard. The pixel ratio follows the quality level only.
- No ceiling height gauge.
- `objectMatrix` is used only by tests; it mirrors the steps `ObjectMesh` takes.
- No compare overlay (variants are not built).
- Moving in 3D: Shift is read when the button goes down, so the mode cannot change mid-drag. A leaning object is hit by its real meshes but snaps and collides as its conservative box. There is no cursor change on the armed object, and no touch gesture beyond a pointer drag.
