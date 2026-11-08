# Derived state and workers

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [walls.md](walls.md), [wall-snapping.md](wall-snapping.md), [rooms.md](rooms.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md), [viewport-3d.md](viewport-3d.md), [history.md](history.md). Internal feature, not user-facing.

## Purpose

Three things update after each commit so that the plan and the 3D view react without rebuilding everything.

1. Store-derived state: wall footprints, room inner polygons and room sides are recomputed for dirty walls, or for the whole level after a structural change.
2. The wall snap index (`Derived.wallSnap`), used by the wall tool and described in [wall-snapping.md](wall-snapping.md), is updated in place for the dirty nodes and walls only (`updateWallSnapIndex`), and built whole only on a project load.
3. A single geometry Web Worker builds wall chunks (walls, trim, glass) for dirty walls, the level meshes (floors, ceilings, bulkheads) when flagged, and the door swing sectors when `swings` or `level` is flagged. The main thread merges chunks and swaps buffers into three.js. Requests coalesce while one is in flight.

The PRD expects image and texture workers (calibration); none exist.

## Data model

- `DirtySet {walls, removedWalls, nodes, level, swings, all}` (`nodes` are the nodes added, moved or removed), `emptyDirty`, `allDirty` in [dirty.ts](../../apps/web/src/store/dirty.ts).
- `ChangeInfo {version, dirty, at, kind}` in [projectStore.ts](../../apps/web/src/store/projectStore.ts).
- `RoomDerived`, `Derived {footprints, rooms, roomSides, wallSnap}` in [derived.ts](../../apps/web/src/store/derived.ts).
- Worker messages in [geometryProtocol.ts](../../apps/web/src/workers/geometryProtocol.ts): `SceneSlice` (with `swings`, every swing door and double door), `BuildRequest {requestId, wallIds, level, swings, scene}`, `CeilingReport`, `LevelMeshes`, `BuildResponse {requestId, walls, level, swings, errors}`.
- `MeshData` (typed arrays, metres) in [mesh.ts](../../packages/geometry/src/mesh.ts); `MeshCache` in [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts).
- Nothing here is persisted.

## Code map

Web store:

- [dirty.ts](../../apps/web/src/store/dirty.ts) - `computeDirty`: patches to dirty walls, level and ceilings. A patch on a wall's `grow` field alone dirties nothing. An opening patch dirties its wall, and also sets `swings` when the opening is a swing door or double door, or when a dirty wall hosts one. `swings` rebuilds only the door swing mesh; `level` (and `all`) implies it. `hasGeometryWork` is unused.
- [derived.ts](../../apps/web/src/store/derived.ts) - `derive`, `emptyDerived`. `derive` also keeps `wallSnap` when the graph object is unchanged, builds it with `buildWallSnapIndex` on `dirty.all`, and otherwise updates it with `updateWallSnapIndex` from [wallSnap.ts](../../packages/geometry/src/wallSnap.ts).
- [graph.ts](../../apps/web/src/store/graph.ts) - `graphOf`. [selectors.ts](../../apps/web/src/store/selectors.ts) - per-entity hooks.
- [projectStore.ts](../../apps/web/src/store/projectStore.ts) - sets `change` on every commit, undo, redo and load.

Workers:

- [geometry.worker.ts](../../apps/web/src/workers/geometry.worker.ts) - `onmessage` -> `buildScene` -> `postMessage` with transferables.
- [geometryCore.ts](../../apps/web/src/workers/geometryCore.ts) - `buildScene`, `buildLevel`, `transferablesOf`.
- [geometryProtocol.ts](../../apps/web/src/workers/geometryProtocol.ts) - message types.

Web viewport:

- [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts) - `startGeometry`, `sliceOf`, `useSceneVersion`, request coalescing, non-worker fallback.
- [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts) - `MeshCache`: per-wall chunks, merged meshes, level, report; `toGeometry`.
- [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx), [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) - consumers.

Geometry (run in the worker or on the main thread):

- [wallMesh.ts](../../packages/geometry/src/wallMesh.ts), [wallPieces.ts](../../packages/geometry/src/wallPieces.ts), [footprints.ts](../../packages/geometry/src/footprints.ts), [ceilings.ts](../../packages/geometry/src/ceilings.ts), [mesh.ts](../../packages/geometry/src/mesh.ts), [innerPolygon.ts](../../packages/geometry/src/innerPolygon.ts), [rooms.ts](../../packages/geometry/src/rooms.ts), [halfEdge.ts](../../packages/geometry/src/halfEdge.ts), [aabbIndex.ts](../../packages/geometry/src/aabbIndex.ts) (used by drags).

## Key flows

1. Commit -> `change {version, dirty, at}` -> `derive`: footprints for dirty walls (or all); rooms and room sides only when `level` or `all` is dirty. `wallSnap` is kept when `graphOf` returns the same graph (so openings, ceilings and object edits reuse it), built fresh on `dirty.all`, and otherwise updated in place for `dirty.nodes`, `dirty.walls` and `dirty.removedWalls`. The instance is therefore the same across thickness and trim edits; nothing holds an older index (history stores patches, the worker gets a plain slice).
2. `geometryClient.handle`: nothing if there is no geometry work; if a request is in flight, merge into the pending one; else send: wall ids (all if `dirty.all`), the level flag, and a scene slice (`sliceOf` copies all nodes, walls and faces, the openings of wanted walls, all sections, and every swing door and double door).
3. Worker: `buildScene` runs `buildWallChunk` for each requested wall and `buildLevel` when `level` is set (rooms, inner polygons, footprints for all walls, bulkheads, door swing sectors, coverage gaps, the overlap report, meshes).
4. Main thread: `onmessage` -> `apply` -> `meshCache.apply` -> version + 1 -> `useSceneVersion {version, lastMeshUpdateMs}` -> flush the pending request.
5. `LevelGeometry` swap effect: `meshCache.merged(kind)` (merges all wall chunks, cached until the next apply) -> `toGeometry` -> `setGeometry` -> `invalidate`.
6. Without `Worker` (jsdom or unsupported), `buildScene` runs synchronously on the main thread.

## Rules and invariants

- Rebuild only dirty walls. The whole level is rebuilt only when flagged.
- `dirty.all` (project load) resets the mesh cache.
- Per-wall errors are collected in the response, not thrown.
- The worker sees only the `SceneSlice` (plain data), never the store.
- `packages/geometry` does not import three; typed arrays are transferred, not copied.
- Latency is measured from `change.at` to `apply`; the e2e budget is 100 ms for a wall edit.
- Query the spatial index instead of scanning all objects during drags.

## Tests

- `computeDirty` has only the thickness and grow cases tested directly ("wall thickness and grow side" in store.test.ts). The swing mesh of `buildScene` is tested in [geometryCore.test.ts](../../apps/web/src/workers/geometryCore.test.ts). No direct tests of `derive`, `geometryClient` coalescing, `meshCache` or `buildScene`. They are covered indirectly by [store.test.ts](../../apps/web/src/store/store.test.ts), [walls.test.ts](../../packages/geometry/src/walls.test.ts), [ceilings.test.ts](../../packages/geometry/src/ceilings.test.ts), [topology.test.ts](../../packages/geometry/src/topology.test.ts), [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) and `AabbGridIndex` in [objects.test.ts](../../packages/geometry/src/objects.test.ts).
- [wall-latency.spec.ts](../../e2e/wall-latency.spec.ts) - edit to 3D within 100 ms.
- The wall snap index is tested in [store.test.ts](../../apps/web/src/store/store.test.ts) ("wall snap index": same instance on thickness and trim, equality with a full build after moves, undo and redo) and [wallSnap.test.ts](../../packages/geometry/src/wallSnap.test.ts).

## Known gaps and decisions

- The level is rebuilt whole on any ceiling or structural change, against the TECH_SPEC "no full-scene rebuild on edit".
- `sliceOf` copies every node, wall and face per request; `meshCache.merged` re-merges every wall chunk on each apply, and three wall meshes are swapped each time (TECH_SPEC says merge per room).
- One worker, no pool; no image or texture workers.
- The non-worker fallback runs on the main thread.
- `hasGeometryWork` is unused.
- TECH_SPEC names `three-mesh-bvh` and `three-bvh-csg`; neither is a dependency (`packages/geometry` depends only on earcut).
- Other O(n) work per commit: `nodeAt` scans all nodes and walls, `reconcile` runs `detectRooms` on every structural commit, `computeDirty` builds node indexes. Fine at room scale.
