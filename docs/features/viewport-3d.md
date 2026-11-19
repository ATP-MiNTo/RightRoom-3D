# 3D viewport

Status: Partial. PRD: [Lighting](../PRD.md#lighting), [Room builder](../PRD.md#room-builder), [Textures and calibration](../PRD.md#textures-and-calibration). Related: [materials.md](materials.md), [app-theme.md](app-theme.md), [environment-lighting.md](environment-lighting.md), [derived-state-and-workers.md](derived-state-and-workers.md), [objects.md](objects.md), [glb-import.md](glb-import.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md).

## Purpose

The 3D pane is lazy-loaded by the shell. It renders the level as one mesh per material id for walls, floors and ceilings, one mesh per opacity group for window glass, and one mesh per surface type for trim, door hardware, bulkheads and door swings, plus every visible object's parts, with orbit controls and on-demand rendering (`frameloop="demand"`). The camera frames the plan when a project loads. Object drags show a transient preview position. An object can be moved in this view: a double-click arms it, a drag moves it over the floor and a Shift-drag changes its height. Lamps, the sun and moon, shadows, the quality level and tone mapping are described in [environment-lighting.md](environment-lighting.md). The `ViewportModule` also carries the time, date and mood overlay (`SkyControls`, which the desktop can fold into the toolbar). Wall geometry avoids hairline seams: a wall flat across its ceiling pieces is one box, boxes cut around a hole are split so shared edges have matching vertices (`stitchRects`), and a wall end that stops inside another wall reaches `JOINT_OVERLAP` (2 mm) into it; see [walls.md](walls.md).

Library materials are drawn on wall faces, floors, ceiling sections and object parts (see [materials.md](materials.md)): colour fills as colour and roughness, photo materials with their albedo and normal textures at the real size (1 UV unit is 1 m, so `repeat = 1000 / realSize`), and as flat grey while the textures load or if an asset is missing. Not built (PRD): KTX2 and GPU texture size by quality level, walk and top-down cameras, ambient occlusion, compare overlay, ceiling height gauge. The canvas background follows the app theme (see [app-theme.md](app-theme.md)).

## Data model

- No persisted 3D settings except one per-device preference: `doorSwings` in [uiStore.ts](../../apps/web/src/store/uiStore.ts) (`rp.doorSwings` in `localStorage`, on by default), whether the door swing areas show. Camera and view state are not saved.
- The canvas background colour comes from `VIEWPORT_BG[selectTheme(s)]` in [theme.ts](../../apps/web/src/store/theme.ts), read from `themePref` and `systemDark` in [uiStore.ts](../../apps/web/src/store/uiStore.ts). Surfaces and lights do not depend on the theme. The pixel ratio comes from the per-device quality level (`rp.quality`).
- Default surface colours and material options are constants in `SURFACES` in [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx). A surface with a library material uses that material's colour (`materialColorHex`) and roughness instead; a photo material with loaded textures sets `map` and `normalMap` and a white base colour (`styleMaterial`).
- `Part.materialId` picks the part's library material in [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) (`PartMesh` reads it with `useMaterial` and the textures with `textureCache.get`, re-rendering through `useSyncExternalStore` when they arrive); without one, or when the material is missing, the part uses `DEFAULT_PART_COLOUR` and `DEFAULT_PART_ROUGHNESS`.
- `useSceneVersion {version, lastMeshUpdateMs}` in [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts); the `meshCache` singleton in [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts); the `objectGroups` map in ObjectMesh.tsx.

## Code map

Web viewport:

- [Viewport.tsx](../../apps/web/src/viewport3d/Viewport.tsx) - `Viewport` (Canvas props; takes a `redrawKey` string prop), `Scene`, `CameraFit`, `Background` (theme-dependent clear colour; it calls `invalidate` when the colour changes because rendering is on demand), `LayoutRedraw` (takes the `redrawKey` prop and invalidates the on-demand canvas whenever it changes; the viewport does not import the layout store, see [layout.md](layout.md)).
- [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) - `createSurfaces`, `syncGroups` (one mesh per material id for walls, floors and ceilings), `restyleGroups` (colour, roughness and textures from the library), `materialGroupsInfo` (E2E: colour, roughness, whether `map` and `normalMap` are set, the albedo `repeat` and the `uvSpan` of the group's UVs), `setGeometry`, the swap effect, `useSwingVisibility`, disposal.
- `ViewportModule` in [Shell.tsx](../../apps/web/src/app/Shell.tsx) - the "Door swings" toggle button over the pane; see [openings.md](openings.md).
- [Lights.tsx](../../apps/web/src/viewport3d/Lights.tsx), [LampMesh.tsx](../../apps/web/src/viewport3d/LampMesh.tsx), [lightApply.ts](../../apps/web/src/viewport3d/lightApply.ts) - the scene's lights; see [environment-lighting.md](environment-lighting.md).
- [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) - `ObjectMesh`, `PartMesh`, `Outline`: position, orientation, mirror scale, part rotation, material colour and roughness; the selection highlight.
- [MoveObject3d.tsx](../../apps/web/src/viewport3d/MoveObject3d.tsx) - `MoveObject3d` (inside the Canvas, renders nothing; listens on the canvas element) and `objectClientPoint` (E2E only). [MoveLamp3d.tsx](../../apps/web/src/viewport3d/MoveLamp3d.tsx) - the same for lamps (`armedLight`, `lampClientPoint` for E2E only; see [environment-lighting.md](environment-lighting.md)). [moveMath.ts](../../apps/web/src/viewport3d/moveMath.ts) - pure `rayToFloor`, `elevationFromRay`, `pickObject` (with the hit distance). [highlight.ts](../../apps/web/src/viewport3d/highlight.ts) - `highlightOf`. [move3d.ts](../../apps/web/src/store/move3d.ts) - the Escape hook (`escapeMove3d`).
- [partGeometry.ts](../../apps/web/src/viewport3d/partGeometry.ts) - `partGeometry` for box, cylinder, L-shape (outline from `shapeFootprint`) and wedge; every UV is in metres.
- [textureCache.ts](../../apps/web/src/viewport3d/textureCache.ts) - `textureCache`: one set of three.js textures (albedo in sRGB, normal map, anisotropy 8, mipmaps, wrap by tiling) per photo material; batched asset reads; `get`, `subscribe`, `getVersion`, `clear`.
- [GlbPart.tsx](../../apps/web/src/viewport3d/GlbPart.tsx), [glbParse.ts](../../apps/web/src/viewport3d/glbParse.ts), [glbFit.ts](../../apps/web/src/viewport3d/glbFit.ts) - imported models.
- [cameraRig.ts](../../apps/web/src/viewport3d/cameraRig.ts) - `frameCamera`.
- [objectTransform.ts](../../apps/web/src/viewport3d/objectTransform.ts) - `objectEuler`, `objectMatrix`, `mirrorScale`. `ObjectMesh` uses `objectEuler`; `objectMatrix` is used only by tests.
- [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts), [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts) - worker client and cache; see [derived-state-and-workers.md](derived-state-and-workers.md).

Web UI:

- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - lazy import and loading fallback. [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `objectBox`, `objectClientPoint`, `sceneVersion`, `lastMeshUpdateMs`, `materialGroups` (surface, material key, colour, roughness, whether `map` and `normalMap` are set, the albedo `repeat` and the `uvSpan` of every wall, floor and ceiling mesh), `objectColors` (colour, roughness and whether a map is set per part mesh) (E2E builds only). The `ViewportModule` also shows the move hint.

Geometry:

- [mesh.ts](../../packages/geometry/src/mesh.ts) - `MeshBuilder` and `MeshData` in metres.

## Key flows

1. `Shell` lazy-loads `Viewport`. `Viewport` calls `startGeometry` in an effect. `Scene` renders `CameraFit`, `Lights`, `LevelGeometry` and one `ObjectMesh` per object id.
2. `LevelGeometry` subscribes to `useSceneVersion`. The swap effect takes `meshCache.mergedWalls()` (wall faces by material id), `meshCache.mergedGlass()` (window panes by opacity bucket) and `meshCache.merged('trim' | 'hardware')`, converts them with `toGeometry`, calls `syncGroups` or `setGeometry` (disposing the old buffers) and then `invalidate`. Floors and ceilings (by material id) are synced only when a new level build arrived. `syncGroups` creates a mesh and a `MeshStandardMaterial` for a new material id (or, for glass, a new opacity bucket: the material opacity and the cast flag come from the bucket, see below), swaps the geometry of an existing one, and removes and disposes the mesh and material of an id that disappeared.
   Material edits take another path: a `useMaterials` subscription calls `restyleGroups` (sets colour, roughness and textures on the existing three.js materials) and `invalidate`; so does the `textureCache` subscription when textures arrive or are disposed. Geometry is not rebuilt and the geometry worker is not asked. A map appearing or going away sets `needsUpdate` on the material (the shader changes); `PartMesh` remounts its material instead.
3. `ObjectMesh`: the group position comes from the drag preview or the object; the rotation is `Euler(tilt, swivel, pivot, 'YXZ')` in radians, so the swivel turns about the world vertical after the lean, and a mirrored object negates its pivot; an inner group carries the mirror scale; `PartMesh` memoises `partGeometry` on the JSON of the shape; mesh parts render through `GlbPart`.
4. Camera: `onCreated` and each project load call `frameCamera` (uses the node extent). The initial `OrbitControls` target is overwritten.
5. Move an object in 3D (Select tool only): a double-click raycasts against `objectGroups` and calls `armObject` (unless a lamp is nearer along the ray: `MoveLamp3d` then arms that lamp instead) (a member of a group arms the group, as a plan click selects it). Arming selects the object and shows the hint "Drag to move, Shift-drag for height, Esc to stop"; the object gets a stronger highlight than a plain selection. A capture-phase `pointerdown` on the canvas that hits the armed object (or a member of the armed group) sets `controls.enabled = false` so the orbit does not start, and a locked object shows "This object is locked" and leaves the orbit alone. After 4 px the drag begins `beginDrag` with the pointer's floor point: the ray meets the horizontal plane at the object's elevation (`rayToFloor`, world z is plan y), and each move calls `controller.move(mm, alt)`. With Shift held at the press, moves intersect the vertical plane through the grab point that faces the camera (`elevationFromRay`) and call `controller.move(startMm, alt, elevation)`. Release commits once (`controller.end()`) and re-enables the orbit. Escape abandons the drag (the orbit comes back, nothing is stored); a second Escape disarms. Selecting anything else, or choosing a tool, disarms.
6. Highlight: `ObjectMesh` subscribes to `highlightOf(ui, id, groupId)` (0 plain, 1 selected or in a selected group, 2 armed). Primitive parts get an emissive tint and every highlighted object a line box (`Outline`) that ignores raycasts.

## Rules and invariants

- 1 unit = 1 m at the three.js boundary, through `toMetres`.
- World mapping: plan (x, y) -> (x, 0, z); object y is height; yaw about +y, the same convention as `footprintOBB` in collision.
- `frameloop="demand"`: every visual change must call `invalidate` (the level swap, `ObjectMesh`, `GlbPart`).
- One mesh per material for the whole level: walls, floors and ceilings get one mesh per material id in use (the key `none` holds unassigned surfaces), so draw calls follow the number of distinct materials, not faces or rooms. Trim, door hardware (knobs and handles, brass `#d4af5a`, `hardware` surface), bulkheads and door swings stay one mesh each. Window glass is one mesh per opacity bucket (a window's `opacity` rounded to 5 percent, so at most 21 meshes, created lazily and disposed when no pane is left in a bucket); a project with no tinted window still has the single bucket `0`, and no window means no glass mesh. Dispose old geometry when swapping, and the mesh and material of a group that disappears.
- A material id missing from the library draws in the surface's default colour and never throws.
- UVs are world metres (1 UV unit = 1 m) on walls, floors, ceilings and every parametric part, so a texture repeats at its real size everywhere. Textures are owned by `textureCache`: components never dispose them, the cache does when a material is deleted or its photo or tiling changes, and it reads all the assets that are missing in one batch.
- A photo material draws the flat fallback colour while loading and when an asset is missing; it never throws.
- Floors and bulkheads are double-sided so they read as solid from below.
- Shadow flags: walls, trim, ceilings, bulkheads and every object part cast and receive; glass always receives, so a pane that the ceiling or walls shade stays dark (before, glass received nothing and panes on interior walls lit up from the sun and lamps), and casts from bucket 5 on, with an ordered-dither shadow whose opacity is the bucket (`glassLightBlock`, via the mesh's `customDepthMaterial` and `customDistanceMaterial`), so the sun, moon and lamps dim in proportion to the opacity and pass freely through a clear pane (bucket 0 casts nothing); door swings neither cast nor receive; floors receive only. The glass material is dull and dark (metalness 0, roughness 0.35, `#7fa3bd`) so it does not glow. Its material opacity is `0.3 + 0.7 * bucket / 100` (0 gives today's clear look, 100 a solid pane), and `depthWrite` is on only at bucket 100, where nothing shows through. `createSurfaces` sets the flags per surface; see [environment-lighting.md](environment-lighting.md).
- The door swing surface is translucent (opacity 0.25) with `depthWrite` off and sits 2 mm above the floor. The toggle only changes its `visible` flag and requests a frame; it never rebuilds geometry.

## Tests

- [Viewport.test.tsx](../../apps/web/src/viewport3d/Viewport.test.tsx) - with react-three-fiber mocked: demand frameloop, and one `invalidate` per `redrawKey` change.
- [MoveObject3d.test.tsx](../../apps/web/src/viewport3d/MoveObject3d.test.tsx) - with react-three-fiber mocked and a real camera and raycaster: arming by double-click, disarming, orbit switched off only on the armed object, floor and Shift drags, Escape, a locked object. [moveMath.test.ts](../../apps/web/src/viewport3d/moveMath.test.ts), [highlight.test.ts](../../apps/web/src/viewport3d/highlight.test.ts).
- [move-3d.spec.ts](../../e2e/move-3d.spec.ts) - double-click, drag, Shift-drag and Escape in the real 3D pane.
- [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - level surface materials, shadow flags, the door swing surface and its visibility following the toggle, and the material groups (one mesh per id, colours, fallbacks, disposal, restyle without new geometry).
- [lightApply.test.ts](../../apps/web/src/viewport3d/lightApply.test.ts) - the writes into three.js lights.
- [materials-apply.spec.ts](../../e2e/materials-apply.spec.ts) - material groups and colours in the real 3D view, a colour edit with no geometry rebuild. [materials-photo.spec.ts](../../e2e/materials-photo.spec.ts) - a photo material on a floor: map, normal map and repeat in the real view, 6 tiles across 360 cm.
- [textureCache.test.ts](../../apps/web/src/viewport3d/textureCache.test.ts) - the cache and photo groups.
- [glbFit.test.ts](../../apps/web/src/viewport3d/glbFit.test.ts), [objectTransform.test.ts](../../apps/web/src/viewport3d/objectTransform.test.ts), [partGeometry.test.ts](../../apps/web/src/viewport3d/partGeometry.test.ts).
- [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts) - 3D render and geometry report. [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts) - `objectBox`. [wall-latency.spec.ts](../../e2e/wall-latency.spec.ts) - `lastMeshUpdateMs`.

## Known gaps and decisions

- The `Viewport` is unmounted while the 3D maker is open, so only one WebGL canvas exists; the maker has its own preview canvas (see [maker.md](maker.md)).
- Textures are WebP at the baked size, not KTX2 with a size per quality level (M4 and M5). Exterior wall faces, trim, glass, bulkheads, wall tops and ends, and imported GLB parts do not take library materials (see [materials.md](materials.md)).
- No walk or top-down camera, no camera switch animation, no adaptive frame guard. The pixel ratio follows the quality level only.
- No ceiling height gauge.
- `objectMatrix` is used only by tests; it mirrors the steps `ObjectMesh` takes.
- No compare overlay (variants are not built).
- Moving in 3D: Shift is read when the button goes down, so the mode cannot change mid-drag. A leaning object is hit by its real meshes but snaps and collides as its conservative box. There is no cursor change on the armed object, and no touch gesture beyond a pointer drag.
