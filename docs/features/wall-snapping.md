# Wall snapping

Status: Built. PRD: [Room builder](../PRD.md#room-builder). Related: [walls.md](walls.md), [plan-view.md](plan-view.md), [object-snapping.md](object-snapping.md), [derived-state-and-workers.md](derived-state-and-workers.md), [units-and-length-input.md](units-and-length-input.md).

## Purpose

While the wall tool is active, the pointer snaps to useful places and the plan shows what it snapped to. In priority order:

1. A wall node (corner). Marker: a ring.
2. A wall midpoint. Marker: a diamond.
3. The crossing of two alignment guides, one vertical and one horizontal, through existing nodes. Marker: a cross.
4. A single alignment guide through an existing node, drawn as a line.
5. A point on a wall's centre line. Marker: a small dot. The label shows a tape-measure distance from the nearer wall end (the "reference corner"), measured from that corner's inner face, such as "35 cm from corner".
6. The grid (`planGrid`), or whole millimetres when the grid is off. No marker.

After the first click, the point also stays on the horizontal or vertical line through the chain start, and a label next to the pointer shows the wall's inner-face length, so it matches what typing the same number produces. While a chain is being drawn, a typed number is shown as typed (the wall is placed so that it is exact), and a pointer length adds half a thickness when the start corner is a known reflex corner: once the chain has turned, its winding is guessed from its turns, and a turn the other way from that winding is reflex. The far end is taken as convex until the next wall turns, and with no winding yet the label is the centre length minus one thickness. In centre-line mode the label is the centre length, and a typed number places the point exactly that far from the chain start. Hovering a wall shows a length input, but hovering never gives it keyboard focus, so shortcuts keep working. The box is armed (focused) by a chain, or by typing a digit, '.' or ',' while hovering a wall; that first character seeds the box. Without a chain, Enter places the point on that wall at the typed distance from the reference corner: it becomes the chain start. During a chain, Enter always means an inner-face length along the drawing axis, even over a wall, and Shift+Enter over a wall means the distance from the corner. While a number is typed during a chain, the preview line ends where Enter would place the point, the label shows the typed length, and over a wall it adds the hint "Shift+Enter: <d> from corner". Holding Alt skips every snap except grid rounding, and keeps the drawing axis.

Capture radii are in screen pixels, converted to mm with the current zoom, so snapping feels the same at every zoom. The old fixed 100 mm radius is gone for walls.

Differences from the PRD: none known.

## Data model

- `WallSnapResult {point, kind, targetId?, referenceNodeId?, distanceMm?, alongWall?, guides}`, `WallSnapKind`, `WallSnapOptions {radiusMm, gridStep, start, alt, guidesOn}` and `WallSnapIndex` in [wallSnap.ts](../../packages/geometry/src/wallSnap.ts). `Guide` comes from [snap.ts](../../packages/geometry/src/snap.ts).
- `WallSnapIndex` holds the graph it was built from, three `AabbGridIndex` instances (nodes, midpoints, wall segments), the incident-walls map, the sorted unique node x and y values, the nodes on each of those values (`xNodes`, `yNodes`) and the extent of the nodes on each (`xSpan`, `ySpan`). It is not persisted. `WallSnapChange {nodes, walls}` names what changed between two graphs.
- `Derived.wallSnap` in [derived.ts](../../apps/web/src/store/derived.ts) holds the current index. `emptyDerived` builds one from an empty graph.
- `WallToolState {start, chain, cursor, alt, snap, typed, error, armed, set}` in the `useWallTool` store in [wall.tsx](../../apps/web/src/plan2d/tools/wall.tsx). `snap` is the last `WallSnapResult`, or null while the tool is idle. `armed` is true when a length character was typed over a wall and the box owns the keyboard. `chain` holds `{from, to, typed, thickness}` for each wall of the current chain and is emptied whenever the chain ends or a new one starts; see [walls.md](walls.md).
- Settings it reads: `planGrid` and `helpers.alignGuides` in [uiStore.ts](../../apps/web/src/store/uiStore.ts). The grid step is `planGrid` here, not the object helper `gridSnap`.

## Code map

Geometry:

- [wallSnap.ts](../../packages/geometry/src/wallSnap.ts) - `buildWallSnapIndex`, `updateWallSnapIndex`, `snapWallPoint`, `pointAtWallDistance`, `touchesWalls`. Internal helpers: `nearestWallHit` (a hit carries the wall's extent `lo` and `hi`), `snapGuides`, `perpendicularHalf`. Exported from [index.ts](../../packages/geometry/src/index.ts).
- [aabbIndex.ts](../../packages/geometry/src/aabbIndex.ts) - `AabbGridIndex`, the spatial index behind every lookup.
- [constants.ts](../../packages/geometry/src/constants.ts) - `MIN_WALL_LENGTH` (10 mm), used for end zones.

Web store:

- [derived.ts](../../apps/web/src/store/derived.ts) - `derive` keeps `wallSnap` when the graph object is the same, builds it on a project load, and otherwise calls `updateWallSnapIndex` for the dirty nodes and walls.
- [dirty.ts](../../apps/web/src/store/dirty.ts) - `DirtySet.nodes`, the nodes added, moved or removed.

Web UI:

- [wall.tsx](../../apps/web/src/plan2d/tools/wall.tsx) - `wallTool`, `useWallTool`, `computeSnap` (pixel radii to mm), `refreshSnap`, `place`, `commitTypedLength`, `typedEnd`, `Marker`, `Overlay` (focus, the capture-phase arming key listener, and a store subscription that refreshes a stale snap). The tool also implements `PlanTool.keepsFocus` ([types.ts](../../apps/web/src/plan2d/tools/types.ts)).
- [PlanView.tsx](../../apps/web/src/plan2d/PlanView.tsx) - calls `keepsFocus` on mousedown and prevents the default, so the canvas does not steal focus from the box.
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - `handleKey` ignores events that are already `defaultPrevented`, which is how the arming key listener keeps a digit from toggling a helper.
- [snapping.ts](../../apps/web/src/plan2d/snapping.ts) - only `axisDirection` is still used by the wall tool. The rest serves other tools; see [plan-view.md](plan-view.md).
- [styles.css](../../apps/web/src/styles.css) - `snap-marker*`, `guide`, `dim-label` and `wall-input` classes.
- [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `getWallSnap`.
- [wallLength.ts](../../apps/web/src/plan2d/tools/wallLength.ts) - `predictedInner`, `startCorner`, `typedCentre`, `correctedStart`, `loopStartNear` and the `ChainWall` type.

## Key flows

1. Pointer move: `wallTool.move` stores the cursor and Alt state, then `refreshSnap` calls `computeSnap`, which converts the pixel radii by the plan scale and calls `snapWallPoint` with `derived.wallSnap`, `planGrid`, the chain start, Alt and `helpers.alignGuides`. The result is stored in `useWallTool.snap`, and `Overlay` draws the guides, preview line, marker and label from it.
2. `snapWallPoint`: picks the drawing axis from the chain start (the dominant of dx and dy), then tries node, midpoint, guides, wall point and grid in order. Candidates that would lie off the drawing line or be shorter than `MIN_WALL_LENGTH` from the start are rejected (`usable`); a rejected guide falls through to the wall point and the grid. A free position along a wall is rounded to the grid and clamped to the wall's extent, and a point within `MIN_WALL_LENGTH` of a wall end is handed to that end's node, so the end zone never produces a point past the wall. A wall that the drawing line crosses wins over a guide that is not nearer (ties go to the wall).
3. Click: `wallTool.down` recomputes the snap and uses its point. The first click sets `start`. Later clicks call `place`.
4. `place`: `touchesWalls` checks whether the end lies on a node or a wall centre line, then `drawWall` commits (see [walls.md](walls.md); `nodeAt` reuses a node or splits a wall, giving a T-joint). The chain ends if the end touched existing geometry, otherwise it continues from the end.
5. Typed distance on a wall: Enter in the input runs `commitTypedLength`, which first calls `refreshSnap` so a snap left over from before an undo or delete is not used. If the snap is a `wall` point with `alongWall` and there is no chain (or Shift is held), `pointAtWallDistance` returns the centre-line point at `distance + perpendicularHalf` from the reference node. With a chain start it calls `place`; without one it sets the chain start. A null result shows "That distance is outside the wall".
6. Typed length otherwise: with a chain start (and no Shift over a wall), the length is an inner-face length, so `typedPlan` places it from its start corner (see [walls.md](walls.md)) along `axisDirection` and `place` keeps `len` as the wall's typed length. In centre-line mode (`lengthMode`, see [walls.md](walls.md)) it is `len` along `axisDirection` and no typed length is kept. The overlay draws the preview to that same point. When the wall closes a loop of the chain, `place` solves the whole loop in the same commit (see [walls.md](walls.md)).
7. Index lifetime: `derive` keeps the index when `prev.wallSnap.graph` is the current graph (`graphOf` memoises per map identity), so openings, ceilings and object edits reuse it. On a project load (`dirty.all`) it builds a fresh one. Otherwise `updateWallSnapIndex(prev, graph, {nodes: dirty.nodes, walls: dirty.walls + dirty.removedWalls})` updates only those nodes and walls and the walls meeting them: node and midpoint and segment entries, incident lists, the sorted xs and ys (binary search) and the spans of the touched coordinates. It updates the index in place and returns the same instance, so a thickness or trim edit keeps the instance and only swaps `graph`. In-place is safe because nothing reads an older index: history keeps patches, the worker gets a plain scene slice, and the tool and tests read `derived.wallSnap` at call time. Because the instance does not change, the overlay watches `change.dirty` for wall or node changes instead of the index identity.
8. Focus: a chain start or a typed length character arms the box and the overlay focuses it (again on every `start`, so a chain keeps it). While armed, `keepsFocus` makes `PlanView` prevent the default of a button-0 mousedown, so clicking the canvas does not blur it. When a chain is not active and the snap stops being an on-wall snap, `refreshSnap` clears `typed`, `error` and `armed`, and the box is blurred.
9. Escape or right-click clears the chain start and disarms the box (`refreshSnap` recomputes the hover snap). `cancel` (tool switch) also clears `snap`.

## Rules and invariants

- Every lookup goes through the index, so cost does not grow with the number of walls.
- Snap radii are screen pixels (`RADIUS_PX` in `wall.tsx`): node 14, midpoint 12, guide intersection 10, guide 6, wall 12. Do not replace them with mm values.
- With a chain start, the result is always exactly on the horizontal or vertical line through it. Walls stay orthogonal.
- Priority is fixed: node, midpoint, guide intersection, guide, wall point, grid. Alt skips all but grid rounding.
- A wall's own line is not offered as an alignment guide while the pointer is on that wall.
- The distance label measures from the inner face of the perpendicular wall at the reference corner when one meets it, and from the centre line otherwise. A wall that runs straight through the corner does not count.
- Typed wall lengths are inner-face lengths. The length label shows what the wall will measure once its room closes (`predictedInner` in [wallLength.ts](../../apps/web/src/plan2d/tools/wallLength.ts)), which is `length - thickness` until a turn gives the start corner.
- Hovering alone never focuses the length box. Only a chain or a length character typed over a wall does.
- A snapped point never lies past a wall's end, and a guide never gives a wall shorter than `MIN_WALL_LENGTH`.
- The snap index is updated for dirty nodes and walls only; it must equal `buildWallSnapIndex` of the same graph.
- When a drawing line crosses a wall, the point is fixed at the crossing (`alongWall` is false) and a typed distance is not offered; typing then means an axis length.
- The snap result carries the geometry only. The plan draws it; nothing about snapping is stored in the project.

## Tests

- [wallSnap.test.ts](../../packages/geometry/src/wallSnap.test.ts) - priority, points on a wall, pixel radii, Alt, chain start, equality with a full scan, index rebuilds, `pointAtWallDistance`, `touchesWalls`, snaps staying inside walls (end zone, short guides, crossing wall against a guide), and a randomised check that `updateWallSnapIndex` equals `buildWallSnapIndex` after node moves, removals, wall adds and removes and thickness changes.
- [wall.test.tsx](../../apps/web/src/plan2d/tools/wall.test.tsx) - overlay markers and labels, Alt, guides helper off, input placement at any zoom, typed distance on a wall, typed axis lengths, focus and arming (hover, first digit, V, Ctrl+Z, hover end), stale snap after undo or delete, typed numbers during a chain over a wall (Enter and Shift+Enter, preview, hint), the closing fit of typed lengths and the live label at convex and reflex corners.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "wall snap index" (update and reuse, same instance for thickness and trim changes, equality with a full build after moves, undo and redo), and the T-joint split at a midpoint.
- [wall-snapping.spec.ts](../../e2e/wall-snapping.spec.ts) - reuse of a corner, T-joint at a midpoint, typed distance on a wall, Alt near a corner, keeping focus in the length box after the first click, hover not taking the keyboard, and Enter against Shift+Enter over a wall. Reads the snap through the `getWallSnap` hook.
- [shared-wall.spec.ts](../../e2e/shared-wall.spec.ts) - holds Alt so the divider stays off the midpoint.

## Known gaps and decisions

- Snap state follows pointer events only. Pressing or releasing Alt without moving the mouse does not refresh the marker.
- `snapPlanPoint`, `nearestNode`, `nearestOnWall` and the 100 mm radii in [snapping.ts](../../apps/web/src/plan2d/snapping.ts) are still used by the opening, column, beam and ceiling tools, so those tools do not get the new snapping. `axisLock` is no longer used by any tool and only its test remains.
- The grid step comes from `planGrid`, while alignment guides follow the object helper `helpers.alignGuides`. There is one toggle for guides in both tools.
- Guides come from existing nodes only, not from the chain start or other pending points.
- `wallSnap.ts` re-implements `wallAxis` and `otherEnd` instead of reusing the ones in the geometry package (review finding 9, not fixed).
- The opening, column, beam and ceiling tools still use the old fixed-radius snapping, and `axisLock` is dead code (review finding 10, not fixed).
- A unit letter is not a trigger for arming the box: the box is armed by a digit, '.' or ',' and then takes unit letters itself. Otherwise `m` over a wall would block the measure shortcut.
- The Alt hint in the footer ("Alt while dragging turns helpers off") does not mention the wall tool.
