# Openings

Status: Partial. PRD: [Room builder](../PRD.md#room-builder). Related: [walls.md](walls.md), [plan-view.md](plan-view.md), [object-snapping.md](object-snapping.md), [viewport-3d.md](viewport-3d.md).

## Purpose

Doors and windows are cut into a wall. With the opening tool (D, or choosing a kind from the toolbar's Door or Window menu) the current kind is placed where the user clicks, on the face the pointer is nearest. The properties panel edits type, width, height, sill, two gaps (one per side), frame width and depth, and the settings of the kind: Opens and Hinge for a swing door and a casement window; Opens, Active leaf and Leaf split for a double door; Panels and Fixed panel for sliding doors and windows; none for a fixed window. A window (all three kinds) also has an Opacity slider for its glass. The plan draws each kind differently: a leaf and arc for a swing door, two leaves and two arcs for a double door, window lines plus a leaf and arc for a casement window, one line per panel with slide arrows for sliding doors and windows, and three lines for a fixed window. 3D builds frames and closed leaves, panels, panes or a sash for each kind, and a knob or handle on every door leaf. Doors interrupt the skirting. In 3D, swing doors and double-door leaves also leave a pale amber area on the floor where they sweep open, which a "Door swings" button over the 3D pane turns on and off.

Differences from the PRD: there are no overlap checks between openings, and 3D draws every kind closed.

## Data model

- `OpeningKind` (swingDoor, slidingDoor, doubleDoor, fixedWindow, casementWindow, slidingWindow) and `Opening {id, wallId, kind, offset, width, height, sill, frame {depth, width}, hinge?, swing?, activeLeaf?, leafSplit?, panels?, fixedPanel?, opacity?}` in [types.ts](../../packages/schema/src/types.ts).
- `openingSchema` in [zod.ts](../../packages/schema/src/zod.ts): width and height positive, sill non-negative, `leafSplit` an integer from 50 to 80, `panels` 2, 3 or 4, `opacity` an integer from 0 to 100. The new keys are listed so zod does not strip them; they only widen the type, so there is no schema version bump or migration. `checkIntegrity` rejects out-of-range values too.
- `OPENING_DEFAULTS` in [actions.ts](../../apps/web/src/store/actions.ts): swing door 900 x 2100, sliding door 1800 x 2100, double door 1600 x 2100, fixed window 1200 x 1200 (sill 900), casement 1000 x 1200 (sill 900), sliding window 1600 x 1200 (sill 900).
- [openings.ts](../../packages/schema/src/openings.ts): `isDoorKind` (a kind ending in Door), the per-kind table `KIND_FIELDS` with `hasSwing` (swing door, double door, casement window), `hasHinge` (swing door, casement window), `hasLeaves` (double door) and `hasPanels` (sliding door, sliding window), the readers `openingSwing` (missing means "in"), `openingHinge` ("left"), `openingOpacity` (0), `openingActiveLeaf` ("left"), `openingLeafSplit` (50), `openingPanels` (2) and `openingFixedPanel` ("none"). Every reader of these fields goes through them.
- Leaf split is the active leaf's integer percent of the width, 50 to 80. The active leaf is the wider one, or equal at 50.
- Fixed panel is Left, Right or None; the other panels slide over it.
- Opacity is how opaque a window's glass is, an integer percent from 0 (clear, and what a missing field means) to 100 (solid). It is only for glazed kinds (`hasOpacity`, the same test as `hasGlass`), so a door never stores it; at 0 the field is deleted rather than stored. The constants `MIN_OPACITY`, `MAX_OPACITY`, `OPACITY_STEP` (5) and `opacityBucket` and `glassLightBlock` (the share of light a pane blocks, bucket / 100), are in [openings.ts](../../packages/schema/src/openings.ts).
- `openingKind` (default swingDoor) in [uiStore.ts](../../apps/web/src/store/uiStore.ts).
- `OpeningIn` (carries the same optional fields) in [wallMesh.ts](../../packages/geometry/src/wallMesh.ts), which uses the schema's `isDoorKind` rather than its own copy and `SceneSlice.openings` (grouped by wall) in [geometryProtocol.ts](../../apps/web/src/workers/geometryProtocol.ts).

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [openings.ts](../../packages/schema/src/openings.ts), [zod.ts](../../packages/schema/src/zod.ts), [integrity.ts](../../packages/schema/src/integrity.ts) - an opening must lie inside its wall.

Geometry:

- [wallMesh.ts](../../packages/geometry/src/wallMesh.ts) - `holeOf`, frames, door leaf and its knobs (`hardware`), window glass grouped by opacity bucket, skirting cut.
- [holes.ts](../../packages/geometry/src/holes.ts) - `subtractHoles`.
- [collision.ts](../../packages/geometry/src/collision.ts) - `swingZone` (a square of the opening's width, or with a `leaf` option the leaf's own width on its hinge jamb), `DOOR_HEIGHT`, door-swing collision.
- [openingLayout.ts](../../packages/geometry/src/openingLayout.ts) - `doubleDoorLeaves` (the two leaf spans, start side first; the active leaf is the wider) and `slidingPanels` (each panel's span, lane, fixed flag and slide direction). The plan symbol and 3D share them.
- [openingGaps.ts](../../packages/geometry/src/openingGaps.ts) - `openingBounds` (the two faces a gap is measured to), `openingGaps` and the inverses `offsetFromLeftGap` and `offsetFromRightGap`. "Left" is the wall-start side and "right" the wall-end side.
- [swingSectors.ts](../../packages/geometry/src/swingSectors.ts) - `swingSectors` (one 90 degree sector per swing door and per double-door leaf, in plan coordinates), `hasFloorSwing`, `SWING_FLOOR_Y`.
- [openingDrag.ts](../../packages/geometry/src/openingDrag.ts) - `wallAxisU` (cursor projected onto the wall axis) and `dragOpeningOffset` (grid snap, then clamp to [0, length - width]).

Web store:

- [actions.ts](../../apps/web/src/store/actions.ts) - `addOpening`, `updateOpening`, `setOpeningGap`, `deleteOpening`, split re-homing in `nodeAt`, `reanchorOpenings`, `removeWalls`.
- [dirty.ts](../../apps/web/src/store/dirty.ts) - an opening change dirties its wall.

Web UI:

- [placement.tsx](../../apps/web/src/plan2d/tools/placement.tsx) - `openingTool`; the side comes from the pointer.
- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `OpeningSymbol`.
- [OpeningGaps.tsx](../../apps/web/src/plan2d/OpeningGaps.tsx) - the gap dimensions drawn while an opening is selected or dragged. [graph.ts](../../apps/web/src/store/graph.ts) (`gapsOf`, `topologyFor`) feeds it and the panel; `endLabels` in [wallRooms.ts](../../apps/web/src/store/wallRooms.ts) names the sides.
- [objectDrag.ts](../../apps/web/src/plan2d/objectDrag.ts) - `swingZones`: one zone per swing door and casement window, and one per leaf of a double door.
- [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) - openings are click targets and, in Select mode, drag handles.
- [openingDrag.ts](../../apps/web/src/plan2d/openingDrag.ts) - `beginOpeningDrag`; the preview lives in `openingOffsets` in [dragStore.ts](../../apps/web/src/store/dragStore.ts).
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - `OpeningPanel`, the gap fields. The kind labels are shared with the Toolbar and the History menu in [openingKinds.ts](../../apps/web/src/store/openingKinds.ts).
- [ViewportModule.tsx](../../apps/web/src/app/ViewportModule.tsx) - the Door swings toggle (`door-swings-toggle`) over the 3D pane, beside the camera switch.
- [OpeningMenu.tsx](../../apps/web/src/app/OpeningMenu.tsx) - the Door menu (Swing, Sliding, Double door) and Window menu (Fixed, Casement, Sliding window): hover, focus or click opens, a choice sets `openingKind`, activates the tool and closes the menu; the button is active while the tool runs with a kind of its family (`aria-pressed`). The old Opening type select (`opening-type`) is gone; its hint is `opening-tool-type`, shown in each menu's heading. [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - D key, Delete.

Workers:

- [geometryClient.ts](../../apps/web/src/viewport3d/geometryClient.ts) (`sliceOf`) - openings per wall and every swing door; [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) - trim, hardware, glass (one mesh per opacity bucket) and door swing meshes.

## Key flows

1. Place: `openingTool.down` (wall targets only) -> side from the pointer -> `addOpening(wallId, u, kind, side)`. The offset is clamped to [50, length - width - 50]; frame depth is `min(thickness, 100)` and frame width 50. The optional fields the kind uses are filled with their defaults (`swing` "in" or "out" from the side, `hinge` "left", `activeLeaf` "left", `leafSplit` 50, `panels` 2, `fixedPanel` "none") and no others are stored. `commit("Add opening")`, not structural; `computeDirty` marks the wall and the worker rebuilds it.
2. Gaps: each side has a gap from the frame edge to the inner face of the nearest crossing wall. `openingBounds` walks the collinear chain of walls from the host wall across nodes, in each direction, to the first node with a perpendicular wall; the face is that node's position plus or minus half the perpendicular wall's thickness (the thickest, if several) towards the opening. A T junction mid-wall (a split node with a stem) counts as a crossing, and a split with no stem is walked through. With no crossing the face is the chain's free end, moved by the end extension `wallShape` gives it. The stored field stays `offset`. The panel shows two fields, test ids `opening-gap-start` and `opening-gap-end`, named by where the side looks on screen (Left or Right for a horizontal wall, Top or Bottom for a vertical one) through `endLabels`. Editing one calls `setOpeningGap`, which computes the new offset (rounded to a whole mm), keeps the width, and commits once through `updateOpening`; it refuses, with a plain message, a gap that would put the opening past either face or outside its host wall.
3. Edit: `OpeningPanel` field ("Opens" offers "Towards <face>" for the two faces, named by `faceLabels` as in [walls.md](walls.md)) -> `updateOpening`: the opening must fit inside the wall and width and height must be at least 100 mm -> `commit("Edit opening")`. Changing the kind deletes every optional field the new kind does not use and fills in the defaults of the ones it lacks, through `KIND_FIELDS` (and the opacity when the new kind is a door); fields the kinds share (swing, hinge, panels) keep their value. Leaf split must be a whole number from 50 to 80 and panels 2, 3 or 4, otherwise the edit is refused with a plain message. Opacity (the `opening-opacity` slider, 0 to 100 in steps of 5, one commit on release) must be a whole number from 0 to 100 on a window; 0 deletes the field.
4. Drag: in Select mode, pressing on an opening selects it; moving more than 4 px starts `beginOpeningDrag`. The cursor is projected onto the host wall axis and the offset becomes `clamp(startOffset + (u - startU), 0, length - width)`, snapped to the plan grid when it is on. The preview is `openingOffsets[id]` in the drag store, read by that opening's symbol and its gap dimensions. Release calls `updateOpening(id, { offset })` once, and only when the offset changed; Escape drops the preview with no commit. Ctrl-click only toggles the selection. The drag clamps to the wall ends only; there is no overlap rule.
5. Delete: Delete key or the panel's red Delete button (`opening-delete`, class `danger-button`: `--danger-strong` fill with white text; see [app-theme.md](app-theme.md)). No confirmation.
6. Geometry: wall pieces minus holes; frame jambs and head; sill rail for windows; skirting cut at door holes. Inside the frame, all drawn closed: a swing door has one 40 mm leaf; a double door two 40 mm leaves split by `leafSplit`; a sliding door one 40 mm box per panel; a fixed window one 6 mm pane; a sliding window one 6 mm pane per panel; a casement window a sash (four 45 mm bars, 40 mm deep) with a pane inside. Alternate sliding panels sit 30 mm either side of the centre line (less if the frame is shallow, so they stay inside it). Every pane of a window goes into the glass group of the window's opacity bucket (`opacityBucket`: the percent rounded to 5), so `WallChunk.glass` is a record by bucket like `wall` is by material.
   Door knobs: each door leaf gets a 50 mm by 50 mm box, 1000 mm above the floor (clamped inside the leaf, so a low or raised door keeps it on the leaf), 60 mm in from the leaf's free edge, through the leaf so it stands 25 mm proud of both faces. Knobs go into the `hardware` mesh (brass), not `trim`. The 3D leaf is drawn closed, so the Hinge setting only decides which end the knob is on, and it is always the end opposite the hinge: a swing door with hinge Left (the hinge at the wall-start end of the opening) has its knob at the wall-end side, hinge Right at the wall-start side, so a knob is never beside a hinge. A double door has one knob on each leaf at the meeting edge, away from both hinges; a sliding door has a handle on the leading edge of each panel that slides (the end it slides towards), on that panel's lane, and none on a fixed panel. A leaf narrower than 170 mm (a knob and its two insets) or lower than 50 mm gets none. Knobs are derived geometry computed in `buildWallChunk`, so they follow hinge, width and kind edits with nothing stored.
7. Door swing areas: `buildLevel` makes a sector from the hinge with the leaf's width as radius, from the closed leaf (along the wall) to the open one (across it) on the `swing` side, 16 segments, as a mesh 2 mm above the floor (`BuildResponse.swings`, a separate mesh from the level meshes). Casement windows are left out because they swing above the floor. `sliceOf` sends every swing door and double door in `SceneSlice.swings`, and `computeDirty` sets `DirtySet.swings`, not `level`, when a swing door or double door changes or a wall hosting one moves, so a door edit or drag rebuilds only the swing mesh and floors, ceilings and bulkheads keep their buffers (`LevelGeometry` swaps them only when a new level arrived). `LevelGeometry` shows them on their own surface (`swing`: amber `#f5a623`, opacity 0.25, transparent, `depthWrite` off, double-sided). The per-device `doorSwings` preference in [uiStore.ts](../../apps/web/src/store/uiStore.ts) (`rp.doorSwings`, on by default) drives `useSwingVisibility`, which sets the mesh's `visible` and calls `invalidate`; flipping it never rebuilds geometry.
8. Plan symbol (local frame: u along the wall, y across it): a swing door is a leaf from the hinge with its arc; a double door has a leaf and arc per jamb, sized by the split; a casement window is the three window lines plus a leaf and arc (`window-leaf`, `window-arc`) on the hinge side towards the Opens face; sliding kinds draw one `panel-line` per panel in alternate lanes a quarter of the thickness either side of the centre, with `door-panel` or `window-panel`, `panel-fixed` on the fixed one, and a short `slide-arrow` on every sliding panel pointing the way it moves. Sliding panels move towards the fixed panel; with no fixed panel the first half moves towards the wall start and the rest towards its end. Every symbol group carries `data-opening-kind`. While an opening is selected, or dragged (from the preview offset), `OpeningGaps` draws both gaps in plan coordinates on the side the door does not swing into: a witness line from each frame edge and from each face, a dimension line between them (`measure-line`) and a `dim-label` through `formatLength` (test ids `opening-gap-label-start` and `-end`).

## Rules and invariants

- A missing `swing` reads as "in" (the -n side), a missing `hinge` as "left", and likewise for the other fields (see the readers above), in the plan symbol, the swing zones and the panel alike.
- Gaps are derived from the stored `offset`, width and the wall graph; they are never stored, so they stay right when walls move.
- An opening stores only the optional fields its kind uses; `delete` removes the rest, never `undefined`.
- Openings stay inside their wall at creation, on edit and while dragged. Creation keeps a 50 mm margin from the wall ends; edit and drag allow 0 to length - width. They follow wall splits and node moves, or are removed.
- Schema: sill >= 0, width and height > 0. `updateOpening` also requires width and height >= 100 mm.
- Frame depth is clamped to the wall thickness in 3D geometry only. The field and the stored value accept any depth, and the hint says so.

## Tests

- [store.test.ts](../../apps/web/src/store/store.test.ts) - "openings when walls move", opacity (validation, undo, deleted at 0, dropped for a door), "openings when a wall is split", "opening gaps", "opening kind changes" (keys added and removed on every kind change, validation).
- [objectDrag.test.ts](../../apps/web/src/plan2d/objectDrag.test.ts) - "swingZones" (casement windows, one zone per double-door leaf).
- [openingGaps.test.ts](../../packages/geometry/src/openingGaps.test.ts) - L corner, T stem, collinear split, free end, either drawing direction, thicknesses, inverses.
- [OpeningGaps.test.tsx](../../apps/web/src/plan2d/OpeningGaps.test.tsx) - the gap dimensions, selected and dragged.
- [openingDrag.test.ts](../../packages/geometry/src/openingDrag.test.ts) - the clamp and axis projection.
- [selectOpening.test.ts](../../apps/web/src/plan2d/tools/selectOpening.test.ts) - one commit per drag, undo, cancel, grid snap.
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - "opening helpers" (including `hasGlass`, `hasOpacity`, `opacityBucket`, `glassLightBlock`), "opening kind fields" (table, defaults, zod round trip, integrity).
- [PropertiesPanel.test.tsx](../../apps/web/src/app/PropertiesPanel.test.tsx) - "opening opacity field" (windows only, one commit on release, the stored value, 0 deletes it), "opening delete button", "opening panel fields" (the fields shown per kind) and "opening gap fields".
- [objects.test.ts](../../packages/geometry/src/objects.test.ts) - "collision" covers `swingZone` (including the leaf option) and `collisionFlags`.
- [swingSectors.test.ts](../../packages/geometry/src/swingSectors.test.ts) - the sector builder. [geometryCore.test.ts](../../apps/web/src/workers/geometryCore.test.ts) - the swing mesh built alone or with the level. [meshCache.test.ts](../../apps/web/src/viewport3d/meshCache.test.ts) - the level keeping its identity while swings are replaced. [doorSwings.test.ts](../../apps/web/src/store/doorSwings.test.ts) - the stored preference. [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - the surface and visibility following the toggle.
- [openingLayout.test.ts](../../packages/geometry/src/openingLayout.test.ts) - leaf and panel layouts.
- [walls.test.ts](../../packages/geometry/src/walls.test.ts) - "opening kinds in 3D": parts, widths and offsets per kind; "door knobs": a knob on both faces at 1000 mm, opposite the hinge for left and right and every width, clamped height, narrow leaves skipped, double door meeting edge, sliding handles; "window opacity groups": panes by bucket.
- [OpeningSymbol.test.tsx](../../apps/web/src/plan2d/OpeningSymbol.test.tsx) - the plan symbol elements per kind.
- [room-shell.spec.ts](../../e2e/room-shell.spec.ts) - the Opacity field for windows only (one commit, kind change, undo), doors and windows are placed on a wall and edited, a door is dragged along its wall, each kind draws a different plan symbol, and a door beside a T wall shows its gaps and moves when one is typed, and the Door swings toggle flips and keeps its preference.

## Known gaps and decisions

- Glass and light. Only windows carry glass (`hasGlass`: fixed, casement and sliding windows); every door leaf is an opaque slab. In 3D the glass receives shadows; clear glass (opacity 0) does not cast them, so light passes through the hole; a pane with opacity casts a dithered shadow that dims the light in proportion. With the Environment light on, the sun and moon are the only daylight: they enter a window that faces them as a window-shaped patch at their real angle, through any hole the walls and ceilings leave open; a window facing away, or one in an interior wall, gets none (see [environment-lighting.md](environment-lighting.md)). Window opacity makes the pane more opaque (material opacity `0.3 + 0.7 * opacity / 100`, solid at 100). Light dims gradually with the opacity: full at 0, less as it rises, none only at 100. A shadow map is binary, so the pane's shadow is ordered-dithered (the share of blocked shadow texels equals the opacity) and the shadow filter averages it, which leaves a faint pattern in the patch (see [environment-lighting.md](environment-lighting.md)).
- Door knobs are a plain square box, not a lever or round knob, and one size for every door; there are no locks, hinges or other hardware. Hardware is not editable (no colour or size field).
- No overlap check between openings on one wall.
- 3D draws every kind closed; there is no open state.
- Panels do not overlap in plan or 3D; they only differ by lane.
- A swing zone is a square of the leaf width and applies to any object whose base is below `DOOR_HEIGHT` (2100 mm), not the opening's height.
- Frame width and depth affect 3D only; the plan draws no frame.
