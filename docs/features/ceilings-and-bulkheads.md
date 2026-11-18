# Ceilings and bulkheads

Status: Partial. PRD: [Ceiling sections](../PRD.md#room-builder). Related: [rooms.md](rooms.md), [walls.md](walls.md), [plan-view.md](plan-view.md), [viewport-3d.md](viewport-3d.md), [derived-state-and-workers.md](derived-state-and-workers.md).

## Purpose

The ceiling tool (S) draws rectangular flat sections at the height set in the toolbar (default 2400 mm). A new section cuts whatever it overlaps (newest wins). After any structural edit sections are clipped to room polygons, and uncovered room area gets a 2700 mm section. Where two sections of different height share an edge, the step is a vertical bulkhead. Walls are split at section edges and take the taller side's height. The plan labels each section with its height, and the Ceiling panel edits the height (1500 to 6000 mm). A selected room's panel edits the room's ceiling height, lists the sections that overlap it and draws new ones inside it.

Differences from the PRD: sections are rectangles (L shapes come only from clipping), there is no 3D height gauge, and no way to delete a section. A section can take a library material. Sloped sections are schema only; the only runtime reader is lamp placement, which evaluates the plane (`planeHeightAt`) to hang a lamp under it (see [environment-lighting.md](environment-lighting.md)).

## Data model

- `CeilingShape` = `{kind: 'flat', height}` or `{kind: 'plane', points}` (plane has no runtime path) and `CeilingSection {id, levelId, polygon, shape, materialId?}` in [types.ts](../../packages/schema/src/types.ts). `materialId` is the section's library material (see [materials.md](materials.md)); it is copied to the pieces a cut or a clip leaves.
- `ceilingSchema` in [zod.ts](../../packages/schema/src/zod.ts).
- `SectionIn` and `Bulkhead {a, b, lowMm, highMm, normal}` in [ceilings.ts](../../packages/geometry/src/ceilings.ts); `SectionHeight` and `WallPiece` in [wallPieces.ts](../../packages/geometry/src/wallPieces.ts); `DEFAULT_CEILING_MM` (2700), `MIN_CEILING_HEIGHT` (1500) and `MAX_CEILING_HEIGHT` (6000) in [constants.ts](../../packages/geometry/src/constants.ts).
- `CeilingReport` and `LevelMeshes` in [geometryProtocol.ts](../../apps/web/src/workers/geometryProtocol.ts).
- `ceilingHeight` (default 2400) in [uiStore.ts](../../apps/web/src/store/uiStore.ts); `setCeilingHeight` there rejects values outside the range.
- `ceilingScope` (a room id or null) and `ceilingSectionsOpen` (room id to boolean) in [uiStore.ts](../../apps/web/src/store/uiStore.ts). Neither is saved. `setTool` clears the scope.
- `RoomSection`, `sectionsInRoom` and `roomBaseHeight` in [roomCeilings.ts](../../apps/web/src/store/roomCeilings.ts).
- `ceilingHeightError` in [ceilingHeight.ts](../../apps/web/src/store/ceilingHeight.ts): the one range check and message, used by the store action and by the toolbar value.

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts).

Geometry:

- [ceilings.ts](../../packages/geometry/src/ceilings.ts) - `bulkheads`, `coverageGaps`, `overlapArea`, `applyNewSection`, edge helpers.
- [polyBoolean.ts](../../packages/geometry/src/polyBoolean.ts) - orthogonal subtract and intersect, `pointInPoly`.
- [wallPieces.ts](../../packages/geometry/src/wallPieces.ts) - `wallPieces` (2700 fallback).
- [mesh.ts](../../packages/geometry/src/mesh.ts) - `polygonMesh`, `MeshBuilder.bulkhead`.

Web store:

- [actions.ts](../../apps/web/src/store/actions.ts) - `addCeilingRect` (with the room scope), `setRoomCeilingHeight`, `setCeilingHeight`; `placeSection` is the one cut-and-add step they share.
- [roomCeilings.ts](../../apps/web/src/store/roomCeilings.ts) - `sectionsInRoom`, `roomBaseHeight`.
- [reconcile.ts](../../apps/web/src/store/reconcile.ts) - clipping and gap fill.
- [dirty.ts](../../apps/web/src/store/dirty.ts) - the ceilings case and `ceilingBoxes`: which walls to rebuild. A patch to `materialId` alone sets `level` and dirties no walls.

Web UI:

- [placement.tsx](../../apps/web/src/plan2d/tools/placement.tsx) - `ceilingTool`, `useCeilingDraft`, `snapCorner`.
- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `CeilingShape` (label).
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - `CeilingPanel` (height and a `MaterialPicker`, applied by `setCeilingMaterial` in [surfaceMaterials.ts](../../apps/web/src/store/surfaceMaterials.ts)). [RoomPanel.tsx](../../apps/web/src/app/RoomPanel.tsx) - the room's ceiling height, the Ceiling sections checkbox, the list and Draw on plan. [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - section height field.

Workers:

- [geometryCore.ts](../../apps/web/src/workers/geometryCore.ts) - `buildLevel`; [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts) - `sliceOf`; [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts) - report; [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) - ceiling and bulkhead meshes; [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `geometryReport`.

## Key flows

1. Draw: `ceilingTool.down` -> `snapCorner` (inner room corners within 100 mm, else grid) -> move updates corner b -> up -> `addCeilingRect(a, b, ceilingHeight)` (rounds, minimum 100 mm) -> `applyNewSection` cuts, splits (extra pieces get new ids) or removes existing sections -> `commit("Add ceiling section", structural)` -> `reconcile` clips to rooms and fills gaps.
2. Room height: `RoomPanel` -> `setRoomCeilingHeight(roomId, height)` -> `ceilingHeightError`; the base height is read with `roomBaseHeight`; every flat section with that height is clipped to the room's inner polygon with `orthoIntersectAll`. A section wholly inside only changes height; otherwise each inside piece is added through `placeSection` (`applyNewSection`), which leaves the outside part with the old height. One structural commit.
3. Scoped draw: "Draw on plan" -> `setTool('ceiling')` then `setCeilingScope(roomId)` -> the plan dims the other rooms -> `addCeilingRect` clips the rectangle to that room's inner polygon, drops pieces with a side under 100 mm, refuses an empty result with "Draw the section inside the selected room", and adds the pieces in one structural commit. `setTool` and Escape clear the scope.
4. Height: `CeilingPanel` -> `setCeilingHeight` (1500 to 6000 mm) -> non-structural commit; the ceilings case in `computeDirty` sets `dirty.level` and the nearby walls.
5. Mesh: `buildScene` -> `wallPieces` per wall -> `buildLevel` -> `bulkheads(sections, footprints)` -> merged meshes; `LevelGeometry` swaps them in.

## Rules and invariants

- Sections do not overlap (`applyNewSection`). The overlap area is reported and should be zero.
- After `reconcile`, sections lie inside rooms and every room area is covered.
- Height is 1500 to 6000 mm (the geometry constants), for an existing section and for the toolbar's new-section height. An out-of-range value is rejected with "Ceiling height must be between 150 cm and 600 cm" through `setMessage`, and the stored value is left unchanged. Minimum section side is 100 mm.
- A room's ceiling height is not stored. It is its base height: the flat height covering the largest area inside the room's inner polygon (a tie goes to the lower height, no flat section gives 2700). Editing it never touches steps of other heights, sloped sections, or the parts of sections that lie in other rooms.
- The Ceiling sections checkbox is UI only (`ceilingSectionsOpen`, not saved, off by default). Unticking only hides the list; it never deletes a section. Rows are the sections with more than zero area inside the room, numbered from 1 by the top-left of the section (y, then x) when shown, so a number can change after an edit. A sloped section appears as "Sloped (not editable yet)" with no height field.
- Wall pieces take the tallest adjacent section height, else 2700.
- Bulkheads exist only where two sections of different height share a collinear edge, minus the parts covered by walls.

## Tests

- [ceilings.test.ts](../../packages/geometry/src/ceilings.test.ts) - boolean ops, coverage gaps, `applyNewSection`, bulkheads.
- [walls.test.ts](../../packages/geometry/src/walls.test.ts) - `wallPieces`.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "ceiling sections", including the height range for `setCeilingHeight` in the actions and in the ui store.
- [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - level surface materials.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "room ceiling height" (base height, a section spanning two rooms, a step that keeps its height, reading order) and "drawing a ceiling section scoped to a room".
- [RoomPanel.test.tsx](../../apps/web/src/app/RoomPanel.test.tsx) - the height field, the checkbox only hiding, rows, sloped rows and Draw on plan. [shortcuts.test.ts](../../apps/web/src/app/shortcuts.test.ts) - Escape clears the scope.
- [room-select.spec.ts](../../e2e/room-select.spec.ts) - tick, Draw on plan, drag across the wall: the new section lies inside the room only and the list grows by one.
- [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts) - an L-shaped room with 270 and 240 cm sections gives one bulkhead.
- Ceiling materials: [surfaceMaterials.test.ts](../../apps/web/src/store/surfaceMaterials.test.ts), [geometryCore.test.ts](../../apps/web/src/workers/geometryCore.test.ts) (ceilings grouped by material), [MaterialPicker.test.tsx](../../apps/web/src/app/MaterialPicker.test.tsx), [materials-apply.spec.ts](../../e2e/materials-apply.spec.ts).

## Known gaps and decisions

- Plane and sloped sections are schema only. The plan label shows 0 for a plane. Known gap: sloped ceilings are not editable in the room panel (the user chose steps now and slopes later); any that exist are listed as "Sloped (not editable yet)".
- No polygon drawing, no 3D height gauge, no UI to delete a section (draw over it). Bulkheads take no material. Sections the app creates itself (gap fill) start with no material.
- Three different defaults: tool 2400, gap fill 2700 (`DEFAULT_CEILING_MM`), and the unused `DEFAULT_CEILING_HEIGHT` 2700 in schema defaults.
- The level (floors, ceilings, bulkheads) is rebuilt whole on every ceiling or structural change.
