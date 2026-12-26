# Performance

Status: Partial. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [viewport-3d.md](viewport-3d.md), [derived-state-and-workers.md](derived-state-and-workers.md), [objects.md](objects.md), [environment-lighting.md](environment-lighting.md), [projects-and-persistence.md](projects-and-persistence.md), [testing.md](testing.md). Internal feature, not user-facing.

## Purpose

The M5 performance pass: a reference project the size the TECH_SPEC budgets are written for ("Performance budgets and testing": 10 rooms, 300 objects), hooks and a spec that measure it, and the fixes the measurements called for. Every number below was measured on this repository's CI-class machine (Linux, 4 cores, Chromium with SwiftShader, that is software GL, no GPU). Software GL is far slower than any real GPU at drawing pixels and compiling shaders, so frame times and open times here are upper bounds that say little about real hardware; draw calls, triangles and store timings carry over. Status is Partial because the budgets are checked on software GL only: the Windows + NVIDIA, MacBook and phone checks are the manual checklist under Known gaps and decisions.

What changed for the user: orbiting a furnished home redraws a fraction of what it did (67 scene draw calls per frame instead of 1,259 at the default quality, and no shadow passes; 84 with the effect composer's passes), so it is smoother; nothing looks different. Heavy imported models redraw far fewer shadow triangles (see Imported models below), and selecting something no longer redraws the shadow maps.

The view is drawn through an effect composer at quality 3 and up (ambient occlusion with FXAA or SMAA, and from 4 screen-space reflections; see [environment-lighting.md](environment-lighting.md)), so the hooks count a frame as the app draws it: every draw of the composer's scene pass, its effect passes and, at 4 and 5, the reflection prepass, which draws the scene once more. The scene's own share (the renderer alone) is reported beside it. The "before" column was measured before the composer existed and is the scene's draws alone.

## Data model

Nothing persisted, no schema change.

- `ReferenceOptions {rooms, cols, objects, history, seed}` and `ReferenceProject {project, entries, cursor, library, materials}` in [referenceProject.ts](../../apps/web/src/test/referenceProject.ts).
- `BatchSource {proxy, geometryKey, geometry, materialKey, material}` in [partBatches.ts](../../apps/web/src/viewport3d/partBatches.ts); `PartLook {color, roughness, map, normalMap}` in [partCache.ts](../../apps/web/src/viewport3d/partCache.ts).
- `OpenTiming` and `RenderStats` in [helpers.ts](../../e2e/helpers.ts) (the hook results).

### Budgets

TECH_SPEC budgets against what was measured here. "Before" is the code before this pass, "after" is with it; both on SwiftShader at 1600 x 900, the median of 3 opens (each from an empty scene, after one warm-up open on the same page) and of 6 wall edits.

| Metric | TECH_SPEC (Windows + NVIDIA) | Before (software GL) | After (software GL) | Spec bound on CI |
| --- | --- | --- | --- | --- |
| Open reference project (`drawnMs`) | <= 2 s (MacBook 3 s, phone 6 s) | 1.8 to 1.9 s (cold first open 2.8 to 3.3 s) | 1.7 to 2.1 s (cold first open 3.3 to 3.6 s) | <= 6 s |
| Wall edit -> 3D updated (`lastMeshUpdateMs`) | <= 100 ms (phone 250 ms) | 14 ms | 14 ms | <= 250 ms |
| Draw calls, orbit frame, quality 3 | <= 500 (phone 200) | 6,953 | 84 (scene 67, composer passes 17) | <= 500 |
| Draw calls, orbit frame, quality 4 | <= 500 | 12,536 | 151 (scene 67, reflection prepass 67, composer passes 17) | <= 500 |
| Draw calls, frame after an edit (shadow maps redrawn), quality 3 / 4 | <= 500 | 6,953 / 12,536 | 467 / 901 (scene 450 / 817; 491 / 949 and scene 474 / 865 before window panes stopped casting) | reported only |
| Orbit frame time, quality 3 (mean / p95) | 60 fps | 507 / 557 ms | 156 / 183 ms through the composer (133 / 156 ms for the scene alone, measured before it) | reported only |
| Triangles per full frame, quality 3 | none | 286,336 | 286,075 for the scene (286,336 before window panes stopped casting; 286,939 with the composer's full-screen passes then) | reported only |
| Live geometries | none | 1,227 | 37 | reported only |
| GPU memory | <= 1.5 GB | not measured | not measured | none |

Timings on software GL move with machine load. The run of the full `pnpm e2e` (four workers in parallel) gave an open median of 2.5 s (cold 3.7 s), an orbit frame of 257 / 356 ms and a wall edit median of 17 ms, with the same draw call and triangle counts; the "after" column comes from the spec run alone.

Unit-level timings (Vitest, `pnpm perf:profile`, the same machine; medians):

| Step | Time |
| --- | --- |
| `parseProject` (the document) | 7.1 ms |
| `parseHistoryEntry` x 5000 | 6.4 ms |
| `derive` with everything dirty (load) | 0.5 ms |
| `loadProject` into the store | 0.5 ms |
| `checkIntegrity` | 0.4 ms |
| Commit: wall thickness (structural, level dirty, 5000-entry history) | 1.8 ms |
| Commit: object move | 0.2 ms |
| `derive` for one dirty wall with `level` set | 0.2 ms |
| Undo + redo | 0.3 ms |
| `revertEntry` (two `checkIntegrity` runs) | 1.6 ms |
| PlanView `groupIds` scan of 300 objects | 0.02 ms |

In the browser, `openProject` (one IndexedDB transaction, zod on the document and 5000 history rows) took 50 to 130 ms of a 1.8 s open; the rest was React mounting the scene and the first frames (shader compiles and shadow passes, all on the CPU with SwiftShader).

### Imported models

A private project of 24 imported models with 19.7 million triangles, 4 shadow casting lamps, quality 3, software GL. Each point lamp draws its shadow map as six faces.

| Metric | Before | With shadow stand-ins |
| --- | --- | --- |
| Shadow triangles per shadow map redraw | 116.4 million | 22.2 million |
| Time until all models are in the scene | 15.6 s | 8 to 11 s |
| Longest main-thread task while opening | 9.6 s | 3.5 to 3.6 s |
| Shadows of all models ready | with the models | after 23 to 26 s, appearing in up to a few steps |

The camera pass still draws the models in full.

## Code map

Reference project and measurement:

- [referenceProject.ts](../../apps/web/src/test/referenceProject.ts) - `referenceProject(options)`: pure and seeded (mulberry32), no DOM. A grid of rooms with shared walls (200 mm exterior, 100 mm interior, skirting), rooms as `detectRooms` finds them (so `reconcile` changes nothing), a door on most interior walls and a window on every exterior one (some tinted), a ceiling section per room, floor and accent-wall materials, a ceiling lamp per room and floor lamps, and objects: two thirds linked copies of four library items (dining chair, stool, dining table, sofa), the rest parametric one-offs of 1 to 4 parts (box, side table, cabinet, planter) with their own sizes and materials. History: `history` object moves that end in the stored document, so undo after a reload walks back through real states. Defaults: 10 rooms (5 x 2), 300 objects, 5000 entries.
- [perfProfile.test.ts](../../apps/web/src/test/perfProfile.test.ts) - the unit-level timings above; skipped unless `RP_PERF=1`. [perf-profile.mjs](../../scripts/perf-profile.mjs) (`pnpm perf:profile`) runs it.
- [testHooks.ts](../../apps/web/src/app/testHooks.ts) (E2E builds only) - `loadReferenceProject(options)` and `loadProject(project, entries, cursor)` (`openStored`: one IndexedDB transaction writes the project, history, cursor, library items and materials, `loadMaterials`, then `switchProject` is timed; returns `openMs`, `sceneMs` (the geometry worker answered for the load), `drawnMs` (two frames later) and `frames`), `renderStats()` (`calls` and `triangles` for a frame that redraws every shadow map, `orbitCalls` and `orbitTriangles` for a camera-only frame, all counted over the whole frame as the app draws it, through the effect composer (`viewComposer`, see [viewport-3d.md](viewport-3d.md)) at quality 3 and up, with three's `info.autoReset` off for that frame; `sceneCalls` and `sceneOrbitCalls`, the same frames drawn by the renderer alone; `composed`; casters, live geometries, textures, programs and meshes), `orbitFrames(n)` (orbits the camera once around the target in `n` synchronous frames drawn as the app draws them, through the composer at quality 3 and up, each followed by a one-pixel read so the GPU finishes; mean and p95 ms), `perfSwitches({batching, shadowCache, shadowStandIns})` (turns a change off to compare) and `partBatches()` (batch stats). The generator is loaded with a dynamic import inside the E2E-only code, so the production build does not contain it.
- [performance.spec.ts](../../e2e/performance.spec.ts) - the measurements (see Tests).

3D view:

- [partCache.ts](../../apps/web/src/viewport3d/partCache.ts) - `RefCache` (reference-counted shared values: `get` in render, `retain` and `release` from effects, the last release disposes), `partGeometries` (one geometry per `shapeKey`), `partMaterials` and `materialFor(look)` (one plain `MeshStandardMaterial` per look: colour, roughness and texture identity), `NO_GEOMETRY`.
- [partBatches.ts](../../apps/web/src/viewport3d/partBatches.ts) - `PartBatcher` and the `partBatches` singleton: one three.js `BatchedMesh` per look and geometry kind (indexed or not), `add`, `remove`, `touch`, `flush`, `stats`; `batchingOn` and `setBatching` (E2E switch).
- [PartBatchLayer.tsx](../../apps/web/src/viewport3d/PartBatchLayer.tsx) - `PartBatchLayer`: puts the batches' root in the scene and flushes them in a `useFrame` callback (priority 0).
- [shadowIndex.ts](../../apps/web/src/viewport3d/shadowIndex.ts) - simplified indices that heavy imported meshes draw into shadow maps (see [glb-import.md](glb-import.md)).
- [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) - `PartMesh` uses the caches and registers batched parts; `ObjectBody` decides which objects are batched and touches their parts when they move.
- [shadowMapCache.ts](../../apps/web/src/viewport3d/shadowMapCache.ts) - `attachShadowCache`, `markShadowsDirty`, `shadowsDirty`. [ShadowCache.tsx](../../apps/web/src/viewport3d/ShadowCache.tsx) - `ShadowCache` (inside the Canvas) and `useSceneInvalidate` (used by `ObjectMesh`, `GlbPart`, `LampMesh`, `Lights` and `LevelGeometry` instead of the bare `invalidate`).

## Key flows

1. Measure: `pnpm build:e2e`, then `pnpm exec playwright test -c e2e/playwright.config.ts --project=app performance` prints `[perf]` lines (and attaches them as test annotations): `open`, `render-q3`, `render-q4`, `orbit-q3`, `wall-edit`, `batched-vs-own` and `cached-vs-live-shadows`. `pnpm perf:profile` prints the unit-level table.
2. Open: the hook writes the generated project into IndexedDB, then `switchProject` runs the real path (`openProject` in [load.ts](../../apps/web/src/persistence/load.ts), `loadProject`, `syncLinkedItems`); the scene mounts 300 `ObjectMesh` components, each `PartMesh` registers with `partBatches`, the next frame flushes the batches and draws the shadow maps once.
3. Batching: `ObjectBody` passes `batched` to its parts when the object is shown, not highlighted (selected or armed), not dragged (no drag preview) and not mirrored. A batched `PartMesh` keeps its mesh in the scene with `visible` false (the proxy) and calls `partBatches.add(id, source)` in a layout effect; leaving the batch (`remove`) shows the mesh again. `ObjectBody` calls `partBatches.touch(partIds)` after every render that changed the object, `PartMesh` after a part change. Before each frame `flush` deletes the instances that left, adds new ones (a geometry is added to a batch once and shared by its instances; a batch out of room is rebuilt at double the size), and copies each member proxy's world matrix (`updateWorldMatrix(true, false)`) into its instance. `BatchedMesh` culls every instance against the camera and each shadow camera and draws the rest with one multi-draw call.
4. Shadow maps: `ShadowCache` sets `gl.shadowMap.autoUpdate = false` and marks the maps for one redraw whenever the project, scene-version or shadow-caster store changes, when a drag preview moves an object or lamp or changes a lamp (`objectPositions`, `lightPoses`, `lightLive`), and when the UI's `quality`, `qualityCap` or `previewDateTime` changes; the scene components mark them again after React commits (`useSceneInvalidate`). A selection, highlight, tool, panel tab, guide line or camera mode change marks nothing. Imported meshes of 50,000 triangles or more draw a simplified index into the maps ([glb-import.md](glb-import.md)). A frame that only moves the camera (orbit, top or walk) reuses the maps: the sun's and moon's shadow cameras are fitted to the plan and the lamps' to their positions, so none depends on the view.
5. Effect composer (quality 3 and up): `PartBatchLayer` flushes at priority 0, then the composer's `useFrame` at priority 1 draws the frame. Its scene pass is an ordinary `gl.render`, so it draws the batches and redraws the shadow maps when they are marked; n8ao's transparency redraw and, at 4 and 5, the reflection prepass (whose override material includes three's batching chunks, so batched parts get their own roughness and normals) run with `shadowMap.autoUpdate` off and never redraw the cached maps. A screenshot draws through the same composer and reuses the maps too. The frame guard's level drop rebuilds the composer, which is not a scene change and does not mark the maps.

## Rules and invariants

- Measure before optimising: every change here has a before and after number in this doc, and a candidate that measured small was left alone (see Known gaps and decisions).
- The reference project is valid: `parseProject`, `parseHistoryEntry`, `parseLibraryItem` and `parseMaterial` accept it, `checkIntegrity` finds nothing, and `reconcile` changes nothing. It is deterministic for a seed.
- Batching never changes the picture: a batched part has the same geometry (shared, exact, metre UVs), material values, shadow flags and world matrix as its own mesh would. Selected, armed, dragged and mirrored objects (a mirror flips the winding, which a batch cannot do per instance), compare ghosts and imported mesh parts draw themselves as before.
- Every part mesh stays in the scene: `objectGroups`, picking (`pickObject`), `objectBox`, `objectColors` and the outline see the proxies, which carry the real geometry and the shared material. Batches never raycast.
- Shared geometries and materials are owned by `partGeometries` and `partMaterials` (meshes use `dispose={null}`); a part's own material (highlight or ghost) is owned by the part and disposed with it; a batch owns its `BatchedMesh` and its copy of the look.
- Nothing is allocated per frame: `flush` returns at once when nothing is dirty, and a moved part only rewrites matrices.
- Anything that changes what casts a shadow must mark the shadow maps, through the stores and fields `ShadowCache` watches or `useSceneInvalidate`; a new UI or drag field that moves or hides a caster or changes a light must be added to that list. Plain `invalidate` is for camera, background, layout, capture, highlight and overlay redraws.
- Window panes cast nothing: the light through a pane with opacity is dimmed in the camera pass of every lit material ([environment-lighting.md](environment-lighting.md), `glassLight.ts`), so the cached shadow maps never hold it and a pane's opacity change shows on the next frame whether or not the maps are redrawn. The panes reach the shader as one shared set of uniforms, written only when a pane changed (`setGlassPanes` compares with a fixed buffer and allocates nothing), from `meshCache.panes()`, which is gathered from the wall chunks once per geometry update; nothing scans the objects. The patch is added through a composed `Material.prototype.onBeforeCompile`, so the batched parts' main programs get it like any other lit material.
- The spec's bounds are loose regression guards for software GL (open <= 6 s, wall edit <= 250 ms as a median, orbit draw calls of the composed frame <= 500 at quality 3 and 4), never the TECH_SPEC budgets themselves.

## Tests

- [referenceProject.test.ts](../../apps/web/src/test/referenceProject.test.ts) - the reference project's size, schema validity, integrity, a no-op `reconcile`, determinism, a scaled-down variant, and undo, `jumpTo(0)` and redo through its history.
- [partBatches.test.ts](../../apps/web/src/viewport3d/partBatches.test.ts) - `RefCache` sharing, disposal and a late holder; shape keys and one geometry per shape; one material per look; one batch per look at the proxies' matrices; split by look and index; touch rewrites matrices; growth keeps every instance; an empty batch disposes its mesh and material and gives back its geometry; geometry deletion with its last instance.
- [shadowMapCache.test.ts](../../apps/web/src/viewport3d/shadowMapCache.test.ts) - maps redrawn only when marked, from attach to detach.
- [ShadowCache.test.tsx](../../apps/web/src/viewport3d/ShadowCache.test.tsx) - which drag and UI fields mark the maps. [shadow-stand-ins.spec.ts](../../e2e/shadow-stand-ins.spec.ts) - shadow stand-ins of a heavy imported model (see [glb-import.md](glb-import.md)).
- [performance.spec.ts](../../e2e/performance.spec.ts) - test 1: the reference project opens (10 rooms, 300 objects, cursor 5000) within 6 s, orbit draw calls at quality 3 and 4 within 500, counted through the effect composer once it is built for the level (`lighting().ao` `low` then `high`, `composed` true), the orbit frame time, and the wall-edit median within 250 ms, all printed. Test 2: a small reference project draws the same top-down picture with batching off and on (under 0.5% of pixels differ; measured 0%), with fewer draw calls; a selected object leaves the batches and comes back; after moving an object with the keyboard the cached-shadow picture equals the one with shadows redrawn every frame.
- Existing specs that cover the proxies and caches unchanged: [move-3d.spec.ts](../../e2e/move-3d.spec.ts), [materials-apply.spec.ts](../../e2e/materials-apply.spec.ts), [materials-photo.spec.ts](../../e2e/materials-photo.spec.ts), [variants.spec.ts](../../e2e/variants.spec.ts), [plan-export.spec.ts](../../e2e/plan-export.spec.ts) (the screenshot), [lighting.spec.ts](../../e2e/lighting.spec.ts) (shadow pixel probes), [object-lean.spec.ts](../../e2e/object-lean.spec.ts), [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts), [wall-latency.spec.ts](../../e2e/wall-latency.spec.ts).

## Known gaps and decisions

- Shadow stand-ins are recomputed on each open; the shadows of a heavy model appear once its stand-in is ready. The camera pass of imported models is unchanged: full detail, one draw per mesh per copy.
- Real devices are not measured. Manual checklist before a release, with the reference project opened through the E2E build's hook (`window.__RP_TEST__.loadReferenceProject()`, then `renderStats()` and `orbitFrames(120)` in the console): Windows + NVIDIA at quality 4 (open <= 2 s, orbit >= 60 fps, wall edit <= 100 ms, draw calls <= 500), MacBook (Apple Silicon) Safari and Chrome at quality 3 (open <= 3 s, >= 60 fps), an iPhone or iPad in Safari and an Android phone in Chrome at quality 1 to 2 (open <= 6 s, >= 30 fps, wall edit <= 250 ms, draw calls <= 200). GPU memory is not measured anywhere.
- Decision: batches use three.js `BatchedMesh` (multi-draw, per-instance culling against the camera and every shadow camera) rather than `InstancedMesh`. Measured on the reference project at quality 3: per-part meshes 6,953 calls and 286,336 triangles per full frame; `InstancedMesh` per geometry and material 584 calls but 910,268 triangles (no per-instance culling, so each lamp shadow face drew every instance), and per room 1,036 calls and 454,888 triangles; `BatchedMesh` 474 calls and 286,336 triangles. Merging static parts per object and material would have left about 600 meshes per pass, over the budget.
- Decision: batches are per look (colour, roughness, textures) for any parametric shape, not only per library item: copies of a library item share batches with each other and with any one-off of the same look, which is fewer calls for the same picture. `BatchedMesh` needs the `WEBGL_multi_draw` extension for one call per batch; without it three.js falls back to one draw per instance (as many calls as before, still correct).
- Decision: shadow maps are cached. Before, every frame (each orbit step) redrew every shadow map: about 5,700 of the 6,953 calls at quality 3. The frame after an edit still redraws them all (450 scene calls at quality 3, 817 at quality 4, over the 500 budget at quality 4 with 8 shadow casters, 7 of them point lamps with 6 faces each; 467 and 901 with the composer); orbit frames do not. Those counts are from after the window glass fix, where panes stopped casting (474, 865, 491 and 949 before: each tinted pane group was drawn into every shadow map).
- The reflection prepass at quality 4 and 5 draws the scene a second time, so an orbit frame there costs about twice the scene's calls (151 against 84 at quality 3); still well inside the budget because the batches keep the scene at 67.
- Open time on software GL did not improve: it is dominated by shader compiles and the first shadow passes on the CPU. The batches add shader variants (`BatchedMesh` main, depth and distance programs) that cost about 100 to 170 ms to compile on SwiftShader on the first open of a page.
- Measured and left alone (small at this size): `openProject`'s zod parse of 5000 history rows (6 to 25 ms in the browser, so history is still parsed before the project opens and undo after a reload is unchanged); mesh asset reads (one `bulkGet`, and the reference project has no imported models); `derive` (0.5 ms for a full rebuild: `topologyOf` instead of the memoised `topologyFor`, the footprint spread and full room detection on every level change cost well under a millisecond, so room detection is not incremental); `projectStore` copying the 5000-entry history array per commit (part of a 0.2 ms commit); PlanView's `groupIds` scan (0.02 ms); `revertEntry` running `checkIntegrity` twice (1.6 ms). The HistoryPanel subscription was not measured separately; the open profile showed no React cost worth chasing.
- `GlbPart` already shares the model's materials and geometry between copies (`Object3D.clone` keeps references); only a compare ghost copies materials, by design. Imported mesh parts are not batched: one draw call per mesh per copy, and the reference project has none, so they are not measured.
- The 3D view still mounts one React component and one hidden proxy mesh per part, so 300 objects still cost React work and matrix updates; only drawing is batched.
- `RefCache.get` in a render React throws away leaves an unheld entry (CPU memory only, nothing uploaded) until that key is next used and released.
- TECH_SPEC's performance layer (Playwright plus Chrome tracing, failing a PR on a 10% regression) is not built: the spec prints numbers and guards only against large regressions, because software GL timings on shared runners vary by tens of percent from run to run.
