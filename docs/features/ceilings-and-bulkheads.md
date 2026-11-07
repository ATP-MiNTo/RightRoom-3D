# Ceilings and bulkheads

Status: Partial. PRD: [Ceiling sections](../PRD.md#room-builder). Related: [rooms.md](rooms.md), [walls.md](walls.md), [plan-view.md](plan-view.md), [viewport-3d.md](viewport-3d.md), [derived-state-and-workers.md](derived-state-and-workers.md).

## Purpose

The ceiling tool (S) draws rectangular flat sections at the height set in the toolbar (default 2400 mm). A new section cuts whatever it overlaps (newest wins). After any structural edit sections are clipped to room polygons, and uncovered room area gets a 2700 mm section. Where two sections of different height share an edge, the step is a vertical bulkhead. Walls are split at section edges and take the taller side's height. The plan labels each section with its height, and the Ceiling panel edits the height (1500 to 6000 mm).

Differences from the PRD: sections are rectangles (L shapes come only from clipping), there is no 3D height gauge, no ceiling material, and no way to delete a section. Sloped sections are schema only.

## Data model

- `CeilingShape` = `{kind: 'flat', height}` or `{kind: 'plane', points}` (plane has no runtime path) and `CeilingSection {id, levelId, polygon, shape, materialId?}` in [types.ts](../../packages/schema/src/types.ts). `materialId` is unused.
- `ceilingSchema` in [zod.ts](../../packages/schema/src/zod.ts).
- `SectionIn` and `Bulkhead {a, b, lowMm, highMm, normal}` in [ceilings.ts](../../packages/geometry/src/ceilings.ts); `SectionHeight` and `WallPiece` in [wallPieces.ts](../../packages/geometry/src/wallPieces.ts); `DEFAULT_CEILING_MM` (2700), `MIN_CEILING_HEIGHT` (1500) and `MAX_CEILING_HEIGHT` (6000) in [constants.ts](../../packages/geometry/src/constants.ts).
- `CeilingReport` and `LevelMeshes` in [geometryProtocol.ts](../../apps/web/src/workers/geometryProtocol.ts).
- `ceilingHeight` (default 2400) in [uiStore.ts](../../apps/web/src/store/uiStore.ts); `setCeilingHeight` there rejects values outside the range.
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

- [actions.ts](../../apps/web/src/store/actions.ts) - `addCeilingRect`, `setCeilingHeight`.
- [reconcile.ts](../../apps/web/src/store/reconcile.ts) - clipping and gap fill.
- [dirty.ts](../../apps/web/src/store/dirty.ts) - the ceilings case and `ceilingBoxes`: which walls to rebuild.

Web UI:

- [placement.tsx](../../apps/web/src/plan2d/tools/placement.tsx) - `ceilingTool`, `useCeilingDraft`, `snapCorner`.
- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `CeilingShape` (label).
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - `CeilingPanel`. [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - section height field.

Workers:

- [geometryCore.ts](../../apps/web/src/workers/geometryCore.ts) - `buildLevel`; [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts) - `sliceOf`; [meshCache.ts](../../apps/web/src/viewport3d/meshCache.ts) - report; [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) - ceiling and bulkhead meshes; [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `geometryReport`.

## Key flows

1. Draw: `ceilingTool.down` -> `snapCorner` (inner room corners within 100 mm, else grid) -> move updates corner b -> up -> `addCeilingRect(a, b, ceilingHeight)` (rounds, minimum 100 mm) -> `applyNewSection` cuts, splits (extra pieces get new ids) or removes existing sections -> `commit("Add ceiling section", structural)` -> `reconcile` clips to rooms and fills gaps.
2. Height: `CeilingPanel` -> `setCeilingHeight` (1500 to 6000 mm) -> non-structural commit; the ceilings case in `computeDirty` sets `dirty.level` and the nearby walls.
3. Mesh: `buildScene` -> `wallPieces` per wall -> `buildLevel` -> `bulkheads(sections, footprints)` -> merged meshes; `LevelGeometry` swaps them in.

## Rules and invariants

- Sections do not overlap (`applyNewSection`). The overlap area is reported and should be zero.
- After `reconcile`, sections lie inside rooms and every room area is covered.
- Height is 1500 to 6000 mm (the geometry constants), for an existing section and for the toolbar's new-section height. An out-of-range value is rejected with "Ceiling height must be between 150 cm and 600 cm" through `setMessage`, and the stored value is left unchanged. Minimum section side is 100 mm.
- Wall pieces take the tallest adjacent section height, else 2700.
- Bulkheads exist only where two sections of different height share a collinear edge, minus the parts covered by walls.

## Tests

- [ceilings.test.ts](../../packages/geometry/src/ceilings.test.ts) - boolean ops, coverage gaps, `applyNewSection`, bulkheads.
- [walls.test.ts](../../packages/geometry/src/walls.test.ts) - `wallPieces`.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "ceiling sections", including the height range for `setCeilingHeight` in the actions and in the ui store.
- [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - level surface materials.
- [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts) - an L-shaped room with 270 and 240 cm sections gives one bulkhead.

## Known gaps and decisions

- Plane and sloped sections are schema only. The plan label shows 0 for a plane.
- No polygon drawing, no 3D height gauge, no ceiling material, no UI to delete a section (draw over it).
- Three different defaults: tool 2400, gap fill 2700 (`DEFAULT_CEILING_MM`), and the unused `DEFAULT_CEILING_HEIGHT` 2700 in schema defaults.
- The level (floors, ceilings, bulkheads) is rebuilt whole on every ceiling or structural change.
