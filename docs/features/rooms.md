# Rooms

Status: Partial. PRD: [Room builder](../PRD.md#room-builder), [Room design variants](../PRD.md#history-variants-and-export). Related: [walls.md](walls.md), [history.md](history.md), [plan-view.md](plan-view.md), [viewport-3d.md](viewport-3d.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md), [objects.md](objects.md), [derived-state-and-workers.md](derived-state-and-workers.md).

## Purpose

Rooms are never drawn. They are the closed faces of the wall graph and are re-detected on every structural edit. A room keeps its id when its old walls overlap the new face (largest overlap wins, ties go to the lowest id). New rooms get the name "Room N" and one variant "Design A". A room that disappears is removed together with its variants, lights and the objects that belong to it (objects outside every room are kept), with their parts. Display and measurement use the room-side (inner) polygon.

Built: shared walls, dividing walls that split a room, typed inner lengths, selecting a room on the plan and renaming it, editing its ceiling height and steps from its panel, giving it a floor material and a material for all its inner faces (see [materials.md](materials.md)), and design variants with compare mode (below).

### Design variants and compare

Each room holds one or more designs ("Design A", "Design B", ...). The room shell is shared by all of them: walls, openings, ceiling sections and the ceiling material. Each design has its own objects, lamps, floor material and wall-face materials. Only the room's active design is drawn in the plan and the 3D view, listed in the Items panel, selectable, snapped to and collided with; the others are kept but not shown. Rooms switch independently.

The Room panel has a Design select (the active design), Add (a new empty design with the next free letter, made active), Duplicate (a copy of the active design with its objects, parts, groups, lamps and materials under fresh ids, made active), Delete (never the last design; deletes its objects and lamps; deleting the active one activates the one before it, else the next) and a Design name field. Each is one undoable commit. On the phone the sidebar lists every room with a select of its designs (and a compare select), so a design can be switched there too.

Compare mode draws one other design of a room as a see-through ghost over the active one, in the plan (reduced opacity, no hit target) and in 3D (transparent materials with depth write off, no shadows, no lamp light, never picked), at the opacity of a slider from 0 to 100 percent (default 50). The Room panel's "Compare with" select (Off by default) picks the design, "Same in all rooms" compares the design of that name in every room that has one, and "Stop comparing" turns it off everywhere. Compare mode is session state only: it is not saved, makes no history entry and resets on reload or when another project opens. Floor and wall-face materials of the compared design are not ghosted; only its objects and lamps are.

Differences from the PRD: none in scope. TECH_SPEC compares "two variants of the same room"; here each room can compare one other design at a time, and several rooms can compare at once.

## Data model

- `Room {id, levelId, name, wallIds, variantIds, activeVariantId}` and `RoomVariant {id, roomId, name, floorMaterialId?, faceMaterials}` in [types.ts](../../packages/schema/src/types.ts). `floorMaterialId` and `faceMaterials` are written by the material apply actions in [surfaceMaterials.ts](../../apps/web/src/store/surfaceMaterials.ts), always on the room's active variant. Objects and lamps carry `roomId` and `variantId` (both or neither). No schema change was needed: these fields exist since schema version 2.
- Compare mode lives in [uiStore.ts](../../apps/web/src/store/uiStore.ts): `compare` (room id to the design drawn as a ghost) and `compareOpacity` (0 to 100, default `DEFAULT_COMPARE_OPACITY` 50), with `setCompare`, `setCompareMap` and `setCompareOpacity`. UI only, never saved. `faceMaterials` keys are `<wallId>:<left|right>` (`faceKey`), for faces that look into this room.
- `roomSchema`, `variantSchema` in [zod.ts](../../packages/schema/src/zod.ts).
- `DetectedRoom {wallIds, nodeIds, edges, area, key}` and `RoomMatch` in [rooms.ts](../../packages/geometry/src/rooms.ts).
- `RoomDerived {inner, edges, area}` in [derived.ts](../../apps/web/src/store/derived.ts), keyed by room id and filled only for rooms whose sorted wall-id key matches a detected face.

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts), [integrity.ts](../../packages/schema/src/integrity.ts) - types; each room has at least one variant and `activeVariantId` is in `variantIds`; an object's or lamp's `variantId` is a known variant of its own room, and never set without a `roomId`.

Geometry:

- [halfEdge.ts](../../packages/geometry/src/halfEdge.ts) - `pruneDanglingWalls`, `traceFaces`.
- [rooms.ts](../../packages/geometry/src/rooms.ts) - `detectRooms`, `matchRooms`, `roomSidesByWall`.
- [innerPolygon.ts](../../packages/geometry/src/innerPolygon.ts) - `innerRoom`: the room-side polygon.
- [measure.ts](../../packages/geometry/src/measure.ts) - `innerLength`.

Web store:

- [reconcile.ts](../../apps/web/src/store/reconcile.ts) - `reconcile`, `roomsAtRisk`, `nextRoomName`, `removeRoom`, `pruneFaceMaterials` (drops face materials of walls that left a room).
- [derived.ts](../../apps/web/src/store/derived.ts) - `derive`.
- [variants.ts](../../apps/web/src/store/variants.ts) - designs: `addVariant`, `duplicateVariant`, `renameVariant`, `deleteVariant`, `setActiveVariant`, `nextVariantName`, `compareAllRooms`; visibility: `inActiveVariant`, `hiddenVariantKey`, `viewOfKey`, `viewOf` and the per-entity hooks `useObjectView` and `useLightView` (`shown`, `ghost` or `off`); `pruneForVariants` and `startVariantGuard` (started by `bootstrap`), which drop selected objects and lamps that are no longer shown and compare choices that became active or were deleted.
- [actions.ts](../../apps/web/src/store/actions.ts) - `roomsOfWall`, `renameRoom`, which refuses an unknown id and an empty or blank name with a message, trims the name and commits nothing when it is unchanged.

Web UI:

- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `RoomFill`, `DimensionLabels`.
- [measure.tsx](../../apps/web/src/plan2d/tools/measure.tsx), [placement.tsx](../../apps/web/src/plan2d/tools/placement.tsx) - snap to inner corners.
- [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) - a room click selects the room on release; a drag past the threshold pans instead.
- [VariantControls.tsx](../../apps/web/src/app/VariantControls.tsx) - `DesignSwitcher` (`variant-select`, `variant-add`, `variant-duplicate`, `variant-delete`, `variant-name`), `CompareControls` (`compare-with`, `compare-opacity` with `compare-opacity-value`, `compare-all-rooms`, `compare-off`), `CompareOpacity`, and `PhoneDesigns` for the phone sidebar (`phone-designs`, per room `phone-room-<id>`, `phone-design-<id>`, `phone-compare-<id>`, and `phone-compare-opacity`).
- [RoomPanel.tsx](../../apps/web/src/app/RoomPanel.tsx) - the Room panel: name field, the design switcher, the Floor material and "All walls of this room" `MaterialPicker`s (`RoomMaterials`), ceiling height, the Ceiling sections list with Draw on plan (see [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md)), the compare controls, and the read-only size. [roomSize.ts](../../apps/web/src/store/roomSize.ts) - `roomSize`: inner width, depth and floor area.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - routes a room selection to `RoomPanel`, and shows "Length in <room> (inner face)" for a wall (or one "Length (centre line)" field in centre-line mode, see [walls.md](walls.md)).
- [actions.ts](../../apps/web/src/objects/actions.ts) - `roomAt`, `reassignRooms`: which room an object belongs to.

Workers:

- [geometryCore.ts](../../apps/web/src/workers/geometryCore.ts) - `buildLevel` builds floors from room polygons, one merged mesh per floor material (the room key links a detected room to its project room).

## Key flows

1. Structural commit -> `reconcile`: `detectRooms(graphOf(p))` -> `matchRooms` against existing rooms -> `removeRoom` for rooms that vanished -> matched rooms get new `wallIds` -> new rooms get a new id, variant "Design A" and name "Room N" -> ceilings are clipped to room polygons and uncovered room area gets a 2700 mm section.
2. `derive` recomputes `detectRooms` and `innerRoom` when the level is dirty.
3. Wall delete -> `previewDeleteWalls` -> `roomsAtRisk` -> confirm text.
4. Select a room: the select tool records the press on a room and selects it on release. Past 4 px of movement the gesture becomes a pan and the selection is cleared. `RoomPanel` edits the name through `renameRoom` and shows the size.
5. Designs: the Room panel's buttons call `addVariant`, `duplicateVariant`, `deleteVariant`, `renameVariant` or `setActiveVariant` -> one `commit` each (labels "Add Design B", "Duplicate Design A", "Delete Design B", "Rename design", "Switch to Design A"; the history row reads "<Room> · Design ("Design A" → "Design B")", see [history.md](history.md)). A switch changes `rooms/<id>/activeVariantId`, so `computeDirty` marks the level and the room's walls and the worker repaints the floor and wall faces from the new design. Every per-entity view hook (`useObjectView`, `useLightView`) re-reads its own entity, so only the objects and lamps of that room change in the plan (`ObjectRect`, `LampSymbol`) and in 3D (`ObjectMesh`, `LampMesh`). `startVariantGuard` then clears a selection that is no longer shown, also after an undo or redo.
6. Compare: "Compare with" -> `uiStore.setCompare(roomId, variantId)`. While any room compares, the plan and the 3D scene mount a second, ghost layer (`ObjectRect ghost`, `LampSymbol ghost`, `ObjectMesh ghost`, `LampMesh ghost`), drawn after the normal one; each ghost component draws only while its entity's view is `ghost`. The slider -> `setCompareOpacity` -> the plan ghosts' `opacity` attribute and, in 3D, `GhostOpacity` writes the new opacity into the ghost materials (`applyGhostOpacity` in [ghost.ts](../../apps/web/src/viewport3d/ghost.ts)) and invalidates one frame; no geometry is rebuilt.
7. Object to room: `roomAt` does point-in-polygon on inner polygons and returns null outside every room; `reassignRooms` runs after moves and sets or deletes `roomId` and `variantId` on the moved object (and on its group, by the group's centre).

## Rules and invariants

- A room is a simple face. A face that uses a wall twice is rejected, and only faces with positive area are rooms.
- One room per face; the id is stable by overlap.
- The room key is the sorted wall ids joined by `|`.
- Each room has at least one variant, and `activeVariantId` is one of them. `deleteVariant` refuses the last one.
- An object or lamp is shown when it has no `roomId` or `variantId`, or its `variantId` is its room's `activeVariantId`. Everything that lists, hits, snaps or lights goes through `inActiveVariant` or the view hooks: the plan and 3D views, the Items panel, the object drag index (`beginDrag`), the lamp supports (`buildPlaceEnv`) and the shadow caster ranking (`CasterSelector`). A lamp of another design is not in the scene, so it lights nothing.
- Every design action is one commit; switching designs is undoable. Compare state is never in the project or the history.
- New objects and lamps go into the active design of the room they land in (`roomAt` returns its `activeVariantId`), and a move into another room takes that room's active design.
- A room's size in the panel comes from its inner polygon (`derived.rooms[id].inner`): width and depth of its bounding box, and the floor area through `formatArea` (m², 2 decimals). It is read only. `RoomDerived.area` is the centre-line area and is not shown.
- A room's ceiling height is derived, not stored: the base height of its sections (see [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md)).
- A room has a non-empty name. Selecting, renaming and Escape do not change the walls; Delete with a room selected does nothing.

## Tests

- [topology.test.ts](../../packages/geometry/src/topology.test.ts) - `detectRooms`, `matchRooms`.
- [innerPolygon.test.ts](../../packages/geometry/src/innerPolygon.test.ts) - inner polygons.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "rooms from drawn walls", "refills a room that grows".
- [selectRoom.test.ts](../../apps/web/src/plan2d/tools/selectRoom.test.ts) - click selects, drag pans, Ctrl-click does nothing.
- [RoomPanel.test.tsx](../../apps/web/src/app/RoomPanel.test.tsx) - the panel's size, rename and the empty-panel hint.
- [variants.test.ts](../../apps/web/src/store/variants.test.ts) - names, add, duplicate (fresh object, part and lamp ids, groups, materials, one undo), rename, delete (objects, parts and lamps go, the neighbour becomes active, the last design stays), switch and undo, history rows, the view functions, the Items panel and the drag index ignoring other designs, the selection and compare guard, compare opacity. [VariantControls.test.tsx](../../apps/web/src/app/VariantControls.test.tsx) - the Room panel's design switcher and compare controls, "Same in all rooms", and the phone's `PhoneDesigns`. [schema.test.ts](../../packages/schema/src/schema.test.ts) - object variants in `checkIntegrity`.
- [variants.spec.ts](../../e2e/variants.spec.ts) - a bedroom with a bed in Design A and a box in Design B: switching shows only one set in the plan and in 3D, compare at 50% shows both with the ghost at opacity 0.5 (transparent, no depth write, no shadow), the slider changes only the opacity, the designs survive a reload and compare does not; undoing a switch clears a selection that is no longer shown. [shortcuts.test.ts](../../apps/web/src/app/shortcuts.test.ts) - Delete and Escape with a room selected. [index.test.ts](../../packages/units/src/index.test.ts) - `formatArea`.
- [room-select.spec.ts](../../e2e/room-select.spec.ts) - select, rename (project and grow labels), drag to pan, Delete keeps the walls, a scoped ceiling draw.
- Ceiling tests of the room panel are listed in [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md).
- Material tests: [surfaceMaterials.test.ts](../../apps/web/src/store/surfaceMaterials.test.ts) (floor, all walls, pruning when a divider splits a room) and [MaterialPicker.test.tsx](../../apps/web/src/app/MaterialPicker.test.tsx) (the room panel pickers); see [materials.md](materials.md).
- [room-shell.spec.ts](../../e2e/room-shell.spec.ts), [shared-wall.spec.ts](../../e2e/shared-wall.spec.ts), [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts) - rooms in the full app.

## Known gaps and decisions

- Materials are stored on the active variant, so each design has its own floor and wall-face materials. Decision: the ceiling material stays on the ceiling section and is shared by every design, like the ceiling itself. A room's materials are lost with the room.
- Compare ghosts only objects and lamps; the compared design's floor and wall materials are not tinted over the active ones.
- In the 2D ghost layer an object under a ghost is still drawn; the ghost is a separate layer drawn after all objects and lamps, so it sits on top.
- Designs cannot be reordered, and a duplicate always lands at the end of the list. Splitting a room with a divider gives the new room only "Design A" (its objects keep their old room and design).
- On the phone designs can be switched and compared, but not added, duplicated, renamed or deleted.
- An object outside every room belongs to no room (`roomId` is optional): it is not counted by `roomsAtRisk` and `removeRoom` never deletes it.
- Only outer faces are rooms. Islands and holes are not modelled.
- Rooms removed by a wall move or a thickness change vanish silently.
- One room can be selected at a time: Ctrl-click on a room does nothing and there is no multi-select of rooms.
