# Walls

Status: Built. PRD: [Room builder](../PRD.md#room-builder). Related: [wall-snapping.md](wall-snapping.md), [rooms.md](rooms.md), [openings.md](openings.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md), [plan-view.md](plan-view.md), [units-and-length-input.md](units-and-length-input.md), [derived-state-and-workers.md](derived-state-and-workers.md).

## Purpose

A wall is an axis-aligned segment between two nodes of one shared graph, with an even thickness (default 100 mm) and optional skirting and crown on each face. The wall tool (W) draws chains: click, click, or type a length after the first click. Snapping while drawing (corners, midpoints, guides, points on a wall, typed distance along a wall) is described in [wall-snapping.md](wall-snapping.md). A wall that ends on another wall splits it (a T-junction). Selecting one wall shows, for each room it encloses, the inner-face length (editable), the thickness, "Move sideways by", skirting and crown toggles per face, and delete. Two rooms that share a wall resize together because both come from one graph.

Differences from the PRD:

- The PRD says thickness grows outward from the inner face. In the code the stored reference is the wall centre line, and both faces are offset by half the thickness. Changing thickness keeps the nodes fixed, so the room-side face moves.
- The PRD wants a material per wall face. `WallFace` has no `materialId`.
- Walls cannot be dragged with the pointer. "Move sideways" is typed only.

## Data model

- `Wall {id, levelId, startNodeId, endNodeId, thickness, faces {left, right}}`, `WallNode {id, levelId, pos}` and `WallFace {skirting?, crown?}` (each `{height, depth}`) in [types.ts](../../packages/schema/src/types.ts). Faces: "left" is the side at `(d.y, -d.x)` of the wall direction.
- `wallSchema` (thickness even, at least 20), `nodeSchema`, `wallFace` in [zod.ts](../../packages/schema/src/zod.ts). Orientation is not checked by the schema.
- `GraphWall` and `GraphIn` in [types.ts](../../packages/geometry/src/types.ts): the geometry view of the graph (no levels, faces or materials). Built by `graphOf` in [graph.ts](../../apps/web/src/store/graph.ts), memoised per map identity.
- `Derived.footprints` in [derived.ts](../../apps/web/src/store/derived.ts).
- Constants: `MIN_WALL_LENGTH` (10 mm) in [constants.ts](../../packages/geometry/src/constants.ts); `DEFAULT_SKIRTING` (80 x 15) in [actions.ts](../../apps/web/src/store/actions.ts); the default crown (60 x 20) is hard-coded in [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx); the tool's default thickness (100) is `wallThickness` in [uiStore.ts](../../apps/web/src/store/uiStore.ts).

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts) - wall types and validation.
- [integrity.ts](../../packages/schema/src/integrity.ts) - thickness rule and one wall per node pair (test-only use).

Geometry:

- [graph.ts](../../packages/geometry/src/graph.ts) - `wallAxis` (throws on diagonal or zero-length), `incidentWalls`, `otherEnd`.
- [orthoNode.ts](../../packages/geometry/src/orthoNode.ts) - `moveNodeOrtho`, `moveWallPerpendicular`, `setInnerLength`: moves keep walls orthogonal.
- [footprints.ts](../../packages/geometry/src/footprints.ts) - `wallFootprint`, joint rules, `topologyOf`.
- [wallMesh.ts](../../packages/geometry/src/wallMesh.ts) - `buildWallChunk`: wall, trim, glass meshes; skirting and crown boxes.
- [wallPieces.ts](../../packages/geometry/src/wallPieces.ts) - `wallPieces`: wall split by ceiling heights.
- [holes.ts](../../packages/geometry/src/holes.ts), [mesh.ts](../../packages/geometry/src/mesh.ts) - hole subtraction and `MeshBuilder`.
- [measure.ts](../../packages/geometry/src/measure.ts) - `innerLength`.
- [graphOps.ts](../../packages/geometry/src/graphOps.ts) - `addWallChain`, `splitWallAt`, `wallsAtNode`, `orphanNodes`. Used by tests only.

Web store:

- [actions.ts](../../apps/web/src/store/actions.ts) - `nodeAt`, `drawWall`, `applyMove`, `reanchorOpenings`, `setWallInnerLength`, `moveWall`, `setWallThickness`, `setWallTrim`, `previewDeleteWalls`, `removeWalls`, `deleteWalls`.
- [reconcile.ts](../../apps/web/src/store/reconcile.ts) - `roomsAtRisk`, `reconcile`.

Web UI:

- [wall.tsx](../../apps/web/src/plan2d/tools/wall.tsx) - `wallTool`, `useWallTool`, `place`, `commitTypedLength`, `Overlay`. Snapping is in [wall-snapping.md](wall-snapping.md).
- [wallSnap.ts](../../packages/geometry/src/wallSnap.ts) - `snapWallPoint`, `pointAtWallDistance`, `touchesWalls`: the wall tool's snapping.
- [snapping.ts](../../apps/web/src/plan2d/snapping.ts) - `axisDirection`, used for typed lengths.
- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `WallShape`.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - `WallPanel`, `confirmLoss`.
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - Delete and Backspace.

Workers:

- [geometryCore.ts](../../apps/web/src/workers/geometryCore.ts) - `buildScene` calls `buildWallChunk` per requested wall.

## Key flows

1. Draw: `PlanView` pointer-down -> `wallTool.down`. Each click uses the point from `snapWallPoint` (see [wall-snapping.md](wall-snapping.md)); the first sets the start and later ones call `place` -> `drawWall`. `drawWall` rejects diagonals, walls under 10 mm and bad thicknesses, calls `nodeAt` for both ends (reuses a node at the same point, or splits a wall whose interior contains it and re-homes its openings), adds the wall with default faces (skirting 80 x 15 on both sides) and calls `commit("Draw wall", structural)`. The chain continues from the end point unless the end touched existing geometry (`touchesWalls`).
2. Typed length: Enter in the length input -> `commitTypedLength` -> `place(start + dir * (len + thickness))`, also when the pointer is on a wall and a chain is active. Without a chain, or with Shift+Enter over a wall, the input places a point at a typed distance along that wall instead (see [wall-snapping.md](wall-snapping.md)). The box is focused by the chain or by typing a digit over a wall, not by hovering. In a closed rectangle this makes the inner face equal the typed length.
3. Inner length: `WallPanel` `LengthField` -> `setWallInnerLength` -> finds the room by its sorted wall ids, `setInnerLength` moves the far node and checks `innerLength` -> `applyMove` -> `commit("Change wall length", structural)` -> `reanchorOpenings`.
4. Move sideways: `moveWall` -> `moveWallPerpendicular` -> `moveNodeOrtho` shifts every node in the wall's x-class (vertical walls) or y-class (horizontal walls). It rejects the move if a wall gets shorter than 10 mm, flips, or crosses a wall that shares no node.
5. Thickness: `setWallThickness` rounds to even, rejects under 20, structural commit.
6. Trim: `setWallTrim` sets or deletes `faces[side][kind]` (not structural). In 3D, `buildWallChunk` emits skirting and crown boxes only on faces where a room lies; doors cut the skirting.
7. Delete: Delete key or the panel button -> `previewDeleteWalls` -> `window.confirm` only if a room with objects would be lost -> `deleteWalls` -> `removeWalls` removes the walls, their openings and orphan nodes -> `reconcile` removes rooms that vanished along with their variants, objects, parts and lights.
8. Render: `derive` recomputes footprints for dirty walls; the selection outline is the SVG polygon; 3D meshes come from the worker.

## Rules and invariants

- Walls are orthogonal: `drawWall` rejects diagonals, `wallAxis` throws on them, `moveNodeOrtho` keeps node classes.
- Minimum length 10 mm. Thickness is even and at least 20 mm (zod, `drawWall`, `setWallThickness`).
- One wall per unordered node pair. Nodes at identical coordinates are merged.
- A split keeps openings on the right piece and removes one that straddles the cut.
- Typed wall lengths are inner-face lengths (room-side).
- Joint rules ([footprints.ts](../../packages/geometry/src/footprints.ts)): a free end is square; at an L-corner the wall with the lower id extends by half the other's thickness; collinear neighbours stop at the node; T stems stop at the through-run face.
- Rebuild only dirty walls (see [derived-state-and-workers.md](derived-state-and-workers.md)).

## Tests

- [topology.test.ts](../../packages/geometry/src/topology.test.ts) - `moveNodeOrtho`, `moveWallPerpendicular`, face tracing, rooms.
- [walls.test.ts](../../packages/geometry/src/walls.test.ts) - holes, mesh builders, `wallPieces`.
- [innerPolygon.test.ts](../../packages/geometry/src/innerPolygon.test.ts) - inner polygons.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "rooms from drawn walls", "editing walls", "openings when walls move", "openings when a wall is split".
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - integrity: thickness.
- [room-shell.spec.ts](../../e2e/room-shell.spec.ts) - 400 x 350 cm inner faces; dimension labels.
- [shared-wall.spec.ts](../../e2e/shared-wall.spec.ts) - move a shared wall 20 cm, both rooms resize.
- [wall-latency.spec.ts](../../e2e/wall-latency.spec.ts) - edit to 3D within 100 ms.

## Known gaps and decisions

- Thickness grows from the centre, but the PRD says outward. Decision pending with the owner: make outer walls grow outward and give inner walls a side option. Until then, a thickness change moves the inner faces silently and the typed inner length is not re-applied.
- No `materialId` on `WallFace`; no skirting or crown material. Crown defaults are hard-coded in the UI.
- Possible bug: the L-corner rule compares random nanoid strings, so which wall extends at a corner is arbitrary per wall pair (not a fixed geometric rule).
- The `graphOps.ts` helpers duplicate `nodeAt` in the store and are used by tests only.
- Deleting a wall warns only when objects would be lost. A room without objects vanishes silently. Moves and thickness changes that remove rooms never warn.
- No pointer drag of walls.
- `window.confirm` is used for the delete warning.
