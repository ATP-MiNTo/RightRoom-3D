# Openings

Status: Partial. PRD: [Room builder](../PRD.md#room-builder). Related: [walls.md](walls.md), [plan-view.md](plan-view.md), [object-snapping.md](object-snapping.md), [viewport-3d.md](viewport-3d.md).

## Purpose

Doors and windows are cut into a wall. With the Door/window tool (D) the kind chosen in the toolbar is placed where the user clicks, on the face the pointer is nearest. The properties panel edits type, width, height, sill, offset, frame width and depth, and the settings of the kind: Opens and Hinge for a swing door and a casement window; Opens, Active leaf and Leaf split for a double door; Panels and Fixed panel for sliding doors and windows; none for a fixed window. The plan draws a swing arc for swing and double doors and plain lines otherwise. 3D builds door leaves, frames, and window glass with sill rails. Doors interrupt the skirting.

Differences from the PRD: the plan and 3D do not yet draw the per-kind settings (a double door draws one leaf and one arc, sliding kinds are plain lines), and there are no overlap checks between openings.

## Data model

- `OpeningKind` (swingDoor, slidingDoor, doubleDoor, fixedWindow, casementWindow, slidingWindow) and `Opening {id, wallId, kind, offset, width, height, sill, frame {depth, width}, hinge?, swing?, activeLeaf?, leafSplit?, panels?, fixedPanel?}` in [types.ts](../../packages/schema/src/types.ts).
- `openingSchema` in [zod.ts](../../packages/schema/src/zod.ts): width and height positive, sill non-negative, `leafSplit` an integer from 50 to 80, `panels` 2, 3 or 4. The new keys are listed so zod does not strip them; they only widen the type, so there is no schema version bump or migration. `checkIntegrity` rejects out-of-range values too.
- `OPENING_DEFAULTS` in [actions.ts](../../apps/web/src/store/actions.ts): swing door 900 x 2100, sliding door 1800 x 2100, double door 1600 x 2100, fixed window 1200 x 1200 (sill 900), casement 1000 x 1200 (sill 900), sliding window 1600 x 1200 (sill 900).
- [openings.ts](../../packages/schema/src/openings.ts): `isDoorKind` (a kind ending in Door), the per-kind table `KIND_FIELDS` with `hasSwing` (swing door, double door, casement window), `hasHinge` (swing door, casement window), `hasLeaves` (double door) and `hasPanels` (sliding door, sliding window), and the readers `openingSwing` (missing means "in"), `openingHinge` ("left"), `openingActiveLeaf` ("left"), `openingLeafSplit` (50), `openingPanels` (2) and `openingFixedPanel` ("none"). Every reader of these fields goes through them.
- Leaf split is the active leaf's integer percent of the width, 50 to 80. The active leaf is the wider one, or equal at 50.
- Fixed panel is Left, Right or None; the other panels slide over it.
- `openingKind` (default swingDoor) in [uiStore.ts](../../apps/web/src/store/uiStore.ts).
- `OpeningIn` (carries the same optional fields) in [wallMesh.ts](../../packages/geometry/src/wallMesh.ts) and `SceneSlice.openings` (grouped by wall) in [geometryProtocol.ts](../../apps/web/src/workers/geometryProtocol.ts).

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

1. Place: `openingTool.down` (wall targets only) -> side from the pointer -> `addOpening(wallId, u, kind, side)`. The offset is clamped to [50, length - width - 50]; frame depth is `min(thickness, 100)` and frame width 50; The optional fields the kind uses are filled with their defaults (`swing` "in" or "out" from the side, `hinge` "left", `activeLeaf` "left", `leafSplit` 50, `panels` 2, `fixedPanel` "none") and no others are stored. `commit("Add opening")`, not structural; `computeDirty` marks the wall and the worker rebuilds it.
2. Edit: `OpeningPanel` field ("Opens" offers "Towards <face>" for the two faces, named by `faceLabels` as in [walls.md](walls.md)) -> `updateOpening`: the opening must fit inside the wall and width and height must be at least 100 mm -> `commit("Edit opening")`. Changing the kind deletes every optional field the new kind does not use and fills in the defaults of the ones it lacks, through `KIND_FIELDS`; fields the kinds share (swing, hinge, panels) keep their value. Leaf split must be a whole number from 50 to 80 and panels 2, 3 or 4, otherwise the edit is refused with a plain message.
3. Drag: in Select mode, pressing on an opening selects it; moving more than 4 px starts `beginOpeningDrag`. The cursor is projected onto the host wall axis and the offset becomes `clamp(startOffset + (u - startU), 0, length - width)`, snapped to the plan grid when it is on. The preview is `openingOffsets[id]` in the drag store, read only by that opening's symbol. Release calls `updateOpening(id, { offset })` once, and only when the offset changed; Escape drops the preview with no commit. Ctrl-click only toggles the selection. The drag clamps to the wall ends only; there is no overlap rule.
4. Delete: Delete key or the panel button. No confirmation.
5. Geometry: wall pieces minus holes; frame jambs and head; sill rail for windows; a 40 mm door leaf; 6 mm window glass; skirting cut at door holes.

## Rules and invariants

- A missing `swing` reads as "in" (the -n side), a missing `hinge` as "left", and likewise for the other fields (see the readers above), in the plan symbol, the swing zones and the panel alike.
- An opening stores only the optional fields its kind uses; `delete` removes the rest, never `undefined`.
- Openings stay inside their wall at creation, on edit and while dragged. Creation keeps a 50 mm margin from the wall ends; edit and drag allow 0 to length - width. They follow wall splits and node moves, or are removed.
- Schema: sill >= 0, width and height > 0. `updateOpening` also requires width and height >= 100 mm.
- Frame depth is clamped to the wall thickness in 3D geometry only. The field and the stored value accept any depth, and the hint says so.

## Tests

- [store.test.ts](../../apps/web/src/store/store.test.ts) - "openings when walls move", "openings when a wall is split", "opening kind changes" (keys added and removed on every kind change, validation).
- [objectDrag.test.ts](../../apps/web/src/plan2d/objectDrag.test.ts) - "swingZones".
- [openingDrag.test.ts](../../packages/geometry/src/openingDrag.test.ts) - the clamp and axis projection.
- [selectOpening.test.ts](../../apps/web/src/plan2d/tools/selectOpening.test.ts) - one commit per drag, undo, cancel, grid snap.
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - "opening helpers", "opening kind fields" (table, defaults, zod round trip, integrity).
- [PropertiesPanel.test.tsx](../../apps/web/src/app/PropertiesPanel.test.tsx) - "opening panel fields": the fields shown per kind.
- [objects.test.ts](../../packages/geometry/src/objects.test.ts) - "collision" covers `swingZone` and `collisionFlags`.
- [room-shell.spec.ts](../../e2e/room-shell.spec.ts) - doors and windows are placed on a wall and edited, and a door is dragged along its wall.

## Known gaps and decisions

- No overlap check between openings on one wall.
- A double door draws one leaf and one arc. 3D uses the same 40 mm leaf for every door kind.
- The swing zone is a square of the door width and applies to any object whose base is below `DOOR_HEIGHT` (2100 mm), not the opening's height.
- Frame width and depth affect 3D only; the plan draws no frame.
