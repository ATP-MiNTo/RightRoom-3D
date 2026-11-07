# Openings

Status: Partial. PRD: [Room builder](../PRD.md#room-builder). Related: [walls.md](walls.md), [plan-view.md](plan-view.md), [object-snapping.md](object-snapping.md), [viewport-3d.md](viewport-3d.md).

## Purpose

Doors and windows are cut into a wall. With the Door/window tool (D) the kind chosen in the toolbar is placed where the user clicks, on the face the pointer is nearest. The properties panel edits type, width, height, sill, offset, frame width and depth, and for door kinds "Opens" and "Hinge". The plan draws a swing arc for swing and double doors and plain lines otherwise. 3D builds door leaves, frames, and window glass with sill rails. Doors interrupt the skirting.

Differences from the PRD: sliding doors and windows have no behaviour of their own, a double door draws one leaf and one arc, and there are no overlap checks between openings.

## Data model

- `OpeningKind` (swingDoor, slidingDoor, doubleDoor, fixedWindow, casementWindow, slidingWindow) and `Opening {id, wallId, kind, offset, width, height, sill, frame {depth, width}, hinge?, swing?}` in [types.ts](../../packages/schema/src/types.ts).
- `openingSchema` in [zod.ts](../../packages/schema/src/zod.ts): width and height positive, sill non-negative.
- `OPENING_DEFAULTS` in [actions.ts](../../apps/web/src/store/actions.ts): swing door 900 x 2100, sliding door 1800 x 2100, double door 1600 x 2100, fixed window 1200 x 1200 (sill 900), casement 1000 x 1200 (sill 900), sliding window 1600 x 1200 (sill 900).
- `isDoorKind`, `openingSwing` (missing means "in") and `openingHinge` (missing means "left") in [openings.ts](../../packages/schema/src/openings.ts); every reader of a door's side goes through them.
- `openingKind` (default swingDoor) in [uiStore.ts](../../apps/web/src/store/uiStore.ts).
- `OpeningIn` in [wallMesh.ts](../../packages/geometry/src/wallMesh.ts) and `SceneSlice.openings` (grouped by wall) in [geometryProtocol.ts](../../apps/web/src/workers/geometryProtocol.ts).

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [openings.ts](../../packages/schema/src/openings.ts), [zod.ts](../../packages/schema/src/zod.ts), [integrity.ts](../../packages/schema/src/integrity.ts) - an opening must lie inside its wall.

Geometry:

- [wallMesh.ts](../../packages/geometry/src/wallMesh.ts) - `holeOf`, frames, door leaf, window glass, skirting cut.
- [holes.ts](../../packages/geometry/src/holes.ts) - `subtractHoles`.
- [collision.ts](../../packages/geometry/src/collision.ts) - `swingZone`, `DOOR_HEIGHT`, door-swing collision.
- [openingDrag.ts](../../packages/geometry/src/openingDrag.ts) - `wallAxisU` (cursor projected onto the wall axis) and `dragOpeningOffset` (grid snap, then clamp to [0, length - width]).

Web store:

- [actions.ts](../../apps/web/src/store/actions.ts) - `addOpening`, `updateOpening`, `deleteOpening`, split re-homing in `nodeAt`, `reanchorOpenings`, `removeWalls`.
- [dirty.ts](../../apps/web/src/store/dirty.ts) - an opening change dirties its wall.

Web UI:

- [placement.tsx](../../apps/web/src/plan2d/tools/placement.tsx) - `openingTool`; the side comes from the pointer.
- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `OpeningSymbol`.
- [objectDrag.ts](../../apps/web/src/plan2d/objectDrag.ts) - `swingZones` (swing and double doors only).
- [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) - openings are click targets and, in Select mode, drag handles.
- [openingDrag.ts](../../apps/web/src/plan2d/openingDrag.ts) - `beginOpeningDrag`; the preview lives in `openingOffsets` in [dragStore.ts](../../apps/web/src/store/dragStore.ts).
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - `OpeningPanel`, `KINDS`.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - opening-type select. [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - D key, Delete.

Workers:

- [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts) (`sliceOf`) - openings per wall; [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) - trim and glass meshes.

## Key flows

1. Place: `openingTool.down` (wall targets only) -> side from the pointer -> `addOpening(wallId, u, kind, side)`. The offset is clamped to [50, length - width - 50]; frame depth is `min(thickness, 100)` and frame width 50; `hinge` ("left") and `swing` ("in" or "out", from the side) are set for door kinds only. `commit("Add opening")`, not structural; `computeDirty` marks the wall and the worker rebuilds it.
2. Edit: `OpeningPanel` field ("Opens" offers "Towards <face>" for the two faces, named by `faceLabels` as in [walls.md](walls.md)) -> `updateOpening`: the opening must fit inside the wall and width and height must be at least 100 mm -> `commit("Edit opening")`. Changing the kind to a door kind fills in a missing `hinge` ("left") and `swing` ("in"); changing it to a window kind deletes both keys.
3. Drag: in Select mode, pressing on an opening selects it; moving more than 4 px starts `beginOpeningDrag`. The cursor is projected onto the host wall axis and the offset becomes `clamp(startOffset + (u - startU), 0, length - width)`, snapped to the plan grid when it is on. The preview is `openingOffsets[id]` in the drag store, read only by that opening's symbol. Release calls `updateOpening(id, { offset })` once, and only when the offset changed; Escape drops the preview with no commit. Ctrl-click only toggles the selection. The drag clamps to the wall ends only; there is no overlap rule.
4. Delete: Delete key or the panel button. No confirmation.
5. Geometry: wall pieces minus holes; frame jambs and head; sill rail for windows; a 40 mm door leaf; 6 mm window glass; skirting cut at door holes.

## Rules and invariants

- A door kind always reads a missing `swing` as "in" (the -n side) and a missing `hinge` as "left", in the plan symbol, the swing zones and the panel alike.
- Openings stay inside their wall at creation, on edit and while dragged. Creation keeps a 50 mm margin from the wall ends; edit and drag allow 0 to length - width. They follow wall splits and node moves, or are removed.
- Schema: sill >= 0, width and height > 0. `updateOpening` also requires width and height >= 100 mm.
- Frame depth is clamped to the wall thickness in 3D geometry only. The field and the stored value accept any depth, and the hint says so.

## Tests

- [store.test.ts](../../apps/web/src/store/store.test.ts) - "openings when walls move", "openings when a wall is split", "opening kind changes".
- [objectDrag.test.ts](../../apps/web/src/plan2d/objectDrag.test.ts) - "swingZones".
- [openingDrag.test.ts](../../packages/geometry/src/openingDrag.test.ts) - the clamp and axis projection.
- [selectOpening.test.ts](../../apps/web/src/plan2d/tools/selectOpening.test.ts) - one commit per drag, undo, cancel, grid snap.
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - "opening helpers".
- [objects.test.ts](../../packages/geometry/src/objects.test.ts) - "collision" covers `swingZone` and `collisionFlags`.
- [room-shell.spec.ts](../../e2e/room-shell.spec.ts) - doors and windows are placed on a wall and edited, and a door is dragged along its wall.

## Known gaps and decisions

- Opens and Hinge are shown for sliding doors. They are stored, but nothing in 2D, 3D or collision uses them for sliding doors.
- No overlap check between openings on one wall.
- A double door draws one leaf and one arc. 3D uses the same 40 mm leaf for every door kind.
- The swing zone is a square of the door width and applies to any object whose base is below `DOOR_HEIGHT` (2100 mm), not the opening's height.
- Frame width and depth affect 3D only; the plan draws no frame.
