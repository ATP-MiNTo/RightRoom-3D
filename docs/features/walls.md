# Walls

Status: Built. PRD: [Room builder](../PRD.md#room-builder). Related: [wall-snapping.md](wall-snapping.md), [rooms.md](rooms.md), [openings.md](openings.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md), [plan-view.md](plan-view.md), [units-and-length-input.md](units-and-length-input.md), [derived-state-and-workers.md](derived-state-and-workers.md).

## Purpose

A wall is an axis-aligned segment between two nodes of one shared graph, with an even thickness (default 100 mm) and optional skirting and crown on each face. The wall tool (W) draws chains: click, click, or type a length after the first click. Snapping while drawing (corners, midpoints, guides, points on a wall, typed distance along a wall) is described in [wall-snapping.md](wall-snapping.md). A wall that ends on another wall splits it (a T-junction). Selecting one wall shows, for each room it encloses, the inner-face length (editable; in centre-line mode one centre-line length instead, see below), the thickness, a "Grow" picker (which face moves outward when the thickness changes; the opposite face stays put), "Move sideways by", skirting and crown toggles per face (each face group is headed by the same face name as the Grow picker), and delete. Two rooms that share a wall resize together because both come from one graph.

Differences from the PRD:

- The PRD says thickness grows outward from the inner face. In the code the stored reference is the wall centre line, and both faces are offset by half the thickness. The Grow picker decides which face moves outward when the thickness changes (the opposite face stays put; Both sides keeps the centre line): by default an outer wall grows outward, so a room keeps its inner size; a wall between two rooms grows on both sides.
- The PRD wants a material per wall face. It is built, but stored on the room variant, not on `WallFace` (see Data model). A face that looks into no room cannot take a material yet.
- Walls cannot be dragged with the pointer. "Move sideways" is typed only.

## Data model

- `Wall {id, levelId, startNodeId, endNodeId, thickness, faces {left, right}, grow?}`, `WallNode {id, levelId, pos}` and `WallFace {skirting?, crown?}` (each `{height, depth}`) in [types.ts](../../packages/schema/src/types.ts). Faces: "left" is the side at `(d.y, -d.x)` of the wall direction; "right" is at `(-d.y, d.x)` and is the room side when the wall is traced with its room on the right.
- `GrowSide` (`'both' | 'left' | 'right'`) and `Wall.grow` in [types.ts](../../packages/schema/src/types.ts), `wallSchema` in [zod.ts](../../packages/schema/src/zod.ts). `grow` names the face that moves outward; it is optional and stored only when the user picks a side, and absent means the automatic default (the picker's Automatic option). No schema version bump. `setWallGrow(id, null)` deletes the field.
- `wallSchema` (thickness even, at least 20), `nodeSchema`, `wallFace` (trim sizes are whole mm of at least 1) in [zod.ts](../../packages/schema/src/zod.ts). Orientation is not checked by the schema.
- `GraphWall` and `GraphIn` in [types.ts](../../packages/geometry/src/types.ts): the geometry view of the graph (no levels, faces or materials). Built by `graphOf` in [graph.ts](../../apps/web/src/store/graph.ts), memoised per map identity.
- Face materials: `RoomVariant.faceMaterials["<wallId>:<left|right>"]` of the active variant of the room the face looks into, written by `setFaceMaterial` and read by `faceMaterialOf` in [surfaceMaterials.ts](../../apps/web/src/store/surfaceMaterials.ts). `nodeAt` copies them to the new piece when it splits a wall. `WallFace` is unchanged.
- `Derived.footprints` in [derived.ts](../../apps/web/src/store/derived.ts).
- Constants: `MIN_WALL_LENGTH` (10 mm) in [constants.ts](../../packages/geometry/src/constants.ts); `DEFAULT_SKIRTING` (80 x 15), `DEFAULT_CROWN` (60 x 20) and `TRIM_RANGES` (skirting height 10 to 300 and depth 1 to 50 mm, crown height 10 to 300 and depth 1 to 100 mm) in [actions.ts](../../apps/web/src/store/actions.ts); the tool's default thickness (100) is `wallThickness` in [uiStore.ts](../../apps/web/src/store/uiStore.ts).

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts) - wall types and validation.
- [integrity.ts](../../packages/schema/src/integrity.ts) - thickness rule and one wall per node pair (test-only use).

Geometry:

- [graph.ts](../../packages/geometry/src/graph.ts) - `wallAxis` (throws on diagonal or zero-length), `incidentWalls`, `otherEnd`.
- [orthoNode.ts](../../packages/geometry/src/orthoNode.ts) - `moveNodeOrtho`, `moveWallPerpendicular`, `setInnerLength`, `setCentreLength` (the far node slides until the node-to-node length is exact) and `checkMove` (the shared validity check for a set of node moves: minimum length, no flip, still straight, no crossing): moves keep walls orthogonal.
- [typedFit.ts](../../packages/geometry/src/typedFit.ts) - `fitTypedLoop` (refits a closed loop so every typed wall has exactly its typed room-side length), `cornerKind` (convex, reflex or straight from two directions and a winding), `guessWinding` (the winding of an open chain from its turns), `centreForInner` and `innerForCentre` (the corner arithmetic). `collinearWallIds` lists the walls of one straight line, the same class `moveWallPerpendicular` carries sideways. `lineBlocker` and `oneSidedThickness` hold the one-sided thickness rule: room block, then the 20 mm floor on every wall of the line, then move validity, returning the moved nodes and the line or a typed error.
- [rooms.ts](../../packages/geometry/src/rooms.ts) - `faceRoomsByWall` (the room on each wall face), `roomSidesOf` and `roomSidesByWall` (the boolean view). `Derived.faceRooms` holds the project room ids per face.
- [growSide.ts](../../packages/geometry/src/growSide.ts) - `growSideOf(wall, roomSides)`: stored side, else Both sides for a wall with rooms on both faces, a wall with no room, else the face without a room ("Outside").
- [footprints.ts](../../packages/geometry/src/footprints.ts) - `wallFootprint`, joint rules, `topologyOf`.
- [wallMesh.ts](../../packages/geometry/src/wallMesh.ts) - `buildWallChunk`: wall, trim, glass meshes; skirting and crown boxes.
- [wallPieces.ts](../../packages/geometry/src/wallPieces.ts) - `wallPieces`: wall split by ceiling heights.
- [holes.ts](../../packages/geometry/src/holes.ts), [mesh.ts](../../packages/geometry/src/mesh.ts) - hole subtraction, `stitchRects` (splits rectangles so shared edges have matching vertices, avoiding T-junctions) and `MeshBuilder`.
- [measure.ts](../../packages/geometry/src/measure.ts) - `innerLength`.
- [graphOps.ts](../../packages/geometry/src/graphOps.ts) - `addWallChain`, `splitWallAt`, `wallsAtNode`, `orphanNodes`. Used by tests only.

Web store:

- [actions.ts](../../apps/web/src/store/actions.ts) - `nodeAt`, `drawWall`, `applyMove`, `reanchorOpenings`, `setWallInnerLength`, `setWallCentreLength`, `closeChainLoop`, `canRetarget`, `moveWall`, `setWallThickness`, `setWallGrow`, `setWallTrim`, `setTrimDimension`, `previewDeleteWalls`, `removeWalls`, `deleteWalls`.
- [reconcile.ts](../../apps/web/src/store/reconcile.ts) - `roomsAtRisk`, `reconcile`.
- [wallRooms.ts](../../apps/web/src/store/wallRooms.ts) - `roomNamesOnFaces`, `faceLabels` (labels for the Grow picker, the face group headings and the door swing options, from `Derived.faceRooms`) and `wallPhrase` (names a wall in messages).

Web UI:

- [wall.tsx](../../apps/web/src/plan2d/tools/wall.tsx) - `wallTool`, `useWallTool` (including the chain of walls just drawn), `place`, `commitTypedLength`, `Overlay`. Snapping is in [wall-snapping.md](wall-snapping.md).
- [wallLength.ts](../../apps/web/src/plan2d/tools/wallLength.ts) - `predictedInner` (the live label's room-side length), `startCorner`, `typedCentre`, `correctedStart` (the true end of the last typed wall) and `loopStartNear` (where a loop closed by the end begins in the chain).
- [wallSnap.ts](../../packages/geometry/src/wallSnap.ts) - `snapWallPoint`, `pointAtWallDistance`, `touchesWalls`: the wall tool's snapping.
- [snapping.ts](../../apps/web/src/plan2d/snapping.ts) - `axisDirection`, used for typed lengths.
- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `WallShape`.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - `WallPanel`, `FaceMaterial` (a `MaterialPicker` in each face group, disabled for a face outside every room), `deleteWallAfterAsking`.
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - Delete and Backspace.

Workers:

- [geometryCore.ts](../../apps/web/src/workers/geometryCore.ts) - `buildScene` calls `buildWallChunk` per requested wall, passing the wall's face materials. [wallMesh.ts](../../packages/geometry/src/wallMesh.ts) emits the wall's two large faces into separate meshes keyed by material id; the ends, top, bottom and opening reveals go to the unassigned group.

## Key flows

1. Draw: `PlanView` pointer-down -> `wallTool.down`. Each click uses the point from `snapWallPoint` (see [wall-snapping.md](wall-snapping.md)); the first sets the start and later ones call `place` -> `drawWall`. `drawWall` rejects diagonals, walls under 10 mm and bad thicknesses, calls `nodeAt` for both ends (reuses a node at the same point, or splits a wall whose interior contains it and re-homes its openings), adds the wall with default faces (skirting 80 x 15 on both sides) and calls `commit("Draw wall", structural)`. The chain continues from the end point unless the end touched existing geometry (`touchesWalls`).
2. Typed length: Enter in the length input -> `commitTypedLength` -> `typedPlan` -> `place`, also when the pointer is on a wall and a chain is active. Without a chain, or with Shift+Enter over a wall, the input places a point at a typed distance along that wall instead (see [wall-snapping.md](wall-snapping.md)). The box is focused by the chain or by typing a digit over a wall, not by hovering. The typed number is the room-side length, so the wall is placed by its corners: the start corner comes from the turn (`startCorner`), with the winding guessed from the running count of right minus left turns (a closed rectilinear loop has four more turns one way; a tie keeps the previous guess, and the first turn is taken as convex), and the far end is taken as convex because the next wall has not turned yet. The centre length is `centreForInner` of those corners (`typedCentre`). `place` records each wall in `useWallTool.chain` with its typed length (tool state only, never saved).
3. Correcting the last wall: when the next wall turns, the last typed wall's far corner is known. If it is reflex (or straight), `correctedStart` gives the true end of the last wall, and `place` moves that end node (`drawWall` with `retarget`, only when exactly one wall ends there, `canRetarget`) in the same commit that draws the new wall, so every wall is right as soon as its next corner is known and each placed wall is one commit. A clicked wall following a typed one keeps its end with the same shift. The preview and the label show the corrected start.
4. Closing a loop: when a wall ends within twice the largest thickness of the start of one of the chain's own walls (both axes) and the loop has a typed wall, the end snaps to that node and `place` calls `closeChainLoop` instead of `drawWall`. The chain end is first moved onto the closing wall's line, then `fitTypedLoop` solves the whole loop (see below) and the node moves and the closing wall are one commit, labelled "Fit typed lengths" when a node moved and "Draw wall" when not, so one undo removes both. It refuses, with the message "The typed lengths could not all be kept, so the walls stay as drawn", when no orthogonal solution keeps every typed value (for example 390 across, 190 for the step and 190 for the bottom of an L: the real step is 200), when a wall would be under 10 mm, or when `checkMove` refuses; then no wall is drawn. `fitTypedLoop` walks the walls in order from the first node, which stays put. A typed wall gets the centre length its corners require, `L - kind(start) * t(previous wall) / 2 - kind(end) * t(next wall) / 2` (a turn the same way as the loop's winding is convex, the other way reflex), an untyped wall keeps its drawn one, the closing wall takes what is left along its own axis, and the last untyped wall on the other axis takes any gap there. If the closing wall was typed its length must be the typed one. A chain that closes onto walls drawn earlier, not its own, is not fitted, and an open chain never is.
5. Inner length: `WallPanel` `LengthField` -> `setWallInnerLength` -> finds the room by its sorted wall ids, `setInnerLength` moves the far node and checks `innerLength` -> `applyMove` -> `commit("Change wall length", structural)` -> `reanchorOpenings`.
   Centre-line mode: the device setting `lengthMode` (`'inner'` by default, `'centre'`, in [uiStore.ts](../../apps/web/src/store/uiStore.ts), shown as the toolbar's Lengths select, see [app-shell.md](app-shell.md)) changes what a wall length means. A typed length in the wall tool is a centre-line length, node to node: `place(start + dir * len)` with no typed value recorded, so nothing is refitted when the chain closes. The wall panel shows one "Length (centre line)" field (`wall-length-0`, also for a wall that encloses no room) that calls `setWallCentreLength` -> `setCentreLength` -> `applyMove` with the same label and the same moves as the inner length, so the far node slides along the wall and the nodes joined to it by perpendicular walls move with it. The plan labels and the history rows follow the mode; see [plan-view.md](plan-view.md) and [history.md](history.md).
6. Move sideways: `moveWall` -> `moveWallPerpendicular` -> `moveNodeOrtho` shifts every node in the wall's x-class (vertical walls) or y-class (horizontal walls). It rejects the move if a wall gets shorter than 10 mm, flips, or crosses a wall that shares no node.
7. Thickness: `setWallThickness` rounds to even, rejects under 20, does nothing for no change, and resolves the grow side with `growSideOf` and `derived.roomSides`. "Both sides" changes only this wall (the centre stays). "Left" or "right" calls `oneSidedThickness`: every wall of the straight line (`collinearWallIds`) gets thickness + change and the line shifts half the change towards the growing face, so the opposite face stays put. Checks run in order. (1) Room block: any other wall on the line blocks when its face on the growing world side has a room, unless its own stored `grow` already equals that same world side (walls may be stored in opposite directions, so faces are mapped to world sides). The selected wall never blocks itself. The message is "This wall line also borders <Room> on that side. Choose Both sides or the other side."; "or the other side" appears only when the other side passes the same check. (2) A wall on the line under 20 mm is refused, naming the wall by its rooms. (3) The move must stay valid (wall under 10 mm, flip, crossing). Thickness and node moves are one structural commit "Change wall thickness" through `applyMove`, so openings are re-anchored and undo is one step. `setWallGrow` is a non-structural commit "Change wall grow side"; `setWallGrow(id, null)` is the Automatic option. `computeDirty` skips fields in `NON_GEOMETRY_WALL_FIELDS` (`grow`); `faces` stays geometry. `nodeAt` copies `grow` to the tail of a split wall.
8. Trim: `setWallTrim` sets or deletes `faces[side][kind]` (not structural). Under each checked trim the wall panel shows Height and Depth fields (`trim-<side>-<kind>-height` and `-depth`), which call `setTrimDimension(wallId, side, kind, dimension, mm)`: it does nothing when the trim is absent or the value is unchanged, refuses a value outside `TRIM_RANGES` with a message, and otherwise makes one non-structural commit. In 3D, `buildWallChunk` emits skirting and crown boxes only on faces where a room lies, using the stored sizes; doors cut the skirting, and a crown never grows taller than its ceiling piece (its height is capped one millimetre below the piece height).
9. Delete: Delete key or the panel button -> `previewDeleteWalls` -> `askConfirm` (see [desktop-app.md](desktop-app.md)) only if a room with objects would be lost -> `deleteWalls` -> `removeWalls` removes the walls, their openings and orphan nodes -> `reconcile` removes rooms that vanished along with their variants, objects, parts and lights.
10. Render: `derive` recomputes footprints for dirty walls; the selection outline is the SVG polygon; 3D meshes come from the worker.

## Rules and invariants

- Mesh seams: `buildWallChunk` builds one box per run of equal-height pieces (not one per ceiling-cut piece), splits the rectangles around a hole with `stitchRects`, and lets an end that stops inside a neighbouring wall reach `JOINT_OVERLAP` (2 mm) into it; the end that grows to a corner's outer edge does not. Footprints, collision and rooms still use the exact tiling. This removes hairlines along wall edges that let the background show through.

- Walls are orthogonal: `drawWall` rejects diagonals, `wallAxis` throws on them, `moveNodeOrtho` keeps node classes.
- Minimum length 10 mm. Thickness is even and at least 20 mm (zod, `drawWall`, `setWallThickness`, and every wall on the line in a one-sided change).
- A stored grow side stays as stored when the wall later becomes inner or outer; the automatic default is resolved at the time of each thickness change.
- One wall per unordered node pair. Nodes at identical coordinates are merged.
- A split keeps openings on the right piece and removes one that straddles the cut.
- A wall length is room-side (inner) unless the device is in centre-line mode, where it is the length from node to node.
- Typed wall lengths in the default mode are inner-face lengths (room-side). Each wall is placed by the corners its turns give, so a notch, an L or a U typed with its true lengths is exact as drawn, and a misguessed winding is repaired when the loop closes. Typed lengths that contradict each other are refused, not forced.
- Joint rules ([footprints.ts](../../packages/geometry/src/footprints.ts)): a free end is square; at an L-corner the horizontal wall (by `wallAxis`) extends by half the vertical wall's thickness and the vertical wall shrinks by half the horizontal wall's, whatever the ids; collinear neighbours stop at the node; T stems stop at the through-run face.
- Rebuild only dirty walls (see [derived-state-and-workers.md](derived-state-and-workers.md)).

## Tests

- [topology.test.ts](../../packages/geometry/src/topology.test.ts) - `moveNodeOrtho`, `moveWallPerpendicular`, face tracing, rooms, footprints including the L-corner owner (same shape under swapped ids), `growSideOf`, `collinearWallIds`, `faceRoomsByWall`, `oneSidedThickness`.
- [walls.test.ts](../../packages/geometry/src/walls.test.ts) - holes, mesh builders, `wallPieces`, custom trim sizes and the crown cap.
- [innerPolygon.test.ts](../../packages/geometry/src/innerPolygon.test.ts) - inner polygons.
- [typedFit.test.ts](../../packages/geometry/src/typedFit.test.ts) - `fitTypedLoop` on chains typed in order with every wall but the closing one (an L, a U, the notch and a rectangle, each clockwise and counter-clockwise), a gap taken by an untyped wall, a slightly different notch closed by the last wall, an L whose typed lengths contradict each other, a typed closing wall, mixed thicknesses, a straight run, a wall left too short and unreadable loops, each clockwise and counter-clockwise where the winding matters; the corner helpers and `guessWinding`.
- [wall.test.tsx](../../apps/web/src/plan2d/tools/wall.test.tsx) - "typed lengths in centre-line mode": node-to-node typing, a room that closes with no fit, the label, and a mode change mid-chain. "typed lengths when the chain closes a room": the notch and an L typed clockwise and counter-clockwise close with exact room-side lengths, an L closed by typing its last length, one undo removes the closing wall, a loop that starts inside the notch is fitted in the closing commit, a rectangle adds no commit, contradicting lengths are refused with a message, an open or clicked chain is not fitted, and the live label.
- [length-mode.spec.ts](../../e2e/length-mode.spec.ts) - centre-line mode: a typed 440 cm wall is 440 cm node to node, the plan labels and the panel field follow the mode, the panel takes a new centre length, and the choice survives a reload.
- [lengthMode.test.ts](../../apps/web/src/store/lengthMode.test.ts) - the setting: default, stored per device, blocked storage.
- [notch.spec.ts](../../e2e/notch.spec.ts) - the user's notch typed on the plan: labels 450 / 350 / 60 / 103 / 60 / 235 / 450 / 688 cm, the lower right wall in line with the upper one, and one undo; and an L typed with its true lengths.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "rooms from drawn walls", "editing walls", "wall thickness and grow side", "openings when walls move", "openings when a wall is split".
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - integrity: thickness; `grow` round trip; trim sizes are whole mm of at least 1.
- [PropertiesPanel.grow.test.tsx](../../apps/web/src/app/PropertiesPanel.grow.test.tsx) - the Grow picker: Automatic first, unique labels, `setWallGrow`.
- [wallRooms.test.ts](../../apps/web/src/store/wallRooms.test.ts) - `faceRooms`, `faceLabels`, `wallPhrase`.
- [PropertiesPanel.test.tsx](../../apps/web/src/app/PropertiesPanel.test.tsx) - "wall length in centre-line mode": the single centre-line field, editing it, a wall with no room, a refused length. "wall face headings": face groups, Grow options and swing options share the labels; "trim sizes": the Height and Depth fields.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "setTrimDimension": ranges, absent trim, unchanged value, one commit.
- [trim-sizes.spec.ts](../../e2e/trim-sizes.spec.ts) - edit skirting and crown sizes on a wall, a refused value, one undo.
- [wall-grow.spec.ts](../../e2e/wall-grow.spec.ts) - thicken the top wall outward (picker starts at Automatic), then on both sides; a refused one-sided change next to another room.
- [room-shell.spec.ts](../../e2e/room-shell.spec.ts) - 400 x 350 cm inner faces; dimension labels.
- [shared-wall.spec.ts](../../e2e/shared-wall.spec.ts) - move a shared wall 20 cm, both rooms resize.
- [wall-latency.spec.ts](../../e2e/wall-latency.spec.ts) - edit to 3D within 100 ms, at quality 2 so no ambient occlusion frame (slow on the suite's software renderer) delays the worker's reply.
- Face materials: [walls.test.ts](../../packages/geometry/src/walls.test.ts) ("wall faces by material"), [surfaceMaterials.test.ts](../../apps/web/src/store/surfaceMaterials.test.ts), [MaterialPicker.test.tsx](../../apps/web/src/app/MaterialPicker.test.tsx) (wall panel), [materials-apply.spec.ts](../../e2e/materials-apply.spec.ts).

## Known gaps and decisions

- Thickness: outer walls grow outward by default and every wall has a Grow picker, as the PRD asks. A wall with no room on either face defaults to Both sides. With one-sided growth, perpendicular end walls at the ends of the line get longer or shorter (known gap, not guarded), and every wall on the straight line changes thickness together. Typed inner lengths are not re-applied after a "Both sides" change, which moves the inner faces. Labels (Grow picker, face group headings, door "Towards ..." options) name the room on a face, "Outside" for the empty face of a wall with a room on the other, and compass names for a free-standing wall (Top side and Bottom side for a horizontal one). The picker has no hint text yet.
- No `materialId` on `WallFace`; face materials live on the room variant. No skirting or crown material. Exterior faces cannot take a material, and a material on a face is lost if the wall stops bounding the room (see [materials.md](materials.md)).
- The `graphOps.ts` helpers duplicate `nodeAt` in the store and are used by tests only.
- Deleting a wall warns only when objects would be lost. A room without objects vanishes silently. Moves and thickness changes that remove rooms never warn.
- No pointer drag of walls.
- Centre-line mode changes lengths only: the thickness, the "Move sideways" offset, gap fields and the Room panel size stay as they were (the room size is always room-side).
- Corners are guessed while drawing: the winding comes from the running turn count and the far end of a wall is taken as convex until the next wall turns. A wrong guess (for example a chain that starts inside a notch) is repaired by the fit when the loop closes, if the chain end is within twice the largest thickness of the start. A chain that ends on walls drawn earlier, or stays open, is not fitted, and its last wall keeps the convex-end assumption.
- `askConfirm` is used for the delete warning.
