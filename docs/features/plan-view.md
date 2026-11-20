# Plan view

Status: Built. PRD: [Room builder](../PRD.md#room-builder). Related: [walls.md](walls.md), [wall-snapping.md](wall-snapping.md), [openings.md](openings.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md), [objects.md](objects.md), [object-snapping.md](object-snapping.md), [app-shell.md](app-shell.md).

## Purpose

The 2D plan is an SVG whose user units are mm with y down. It draws a grid, room fills, wall footprints, openings, ceiling labels, object footprints (one shape per part: a rectangle for a box, a circle for a cylinder, the L polygon for an L-shape; with a front line, clearance zone and group outline), dimension labels on each room wall, and tool overlays. The labels show the room-side length of each wall inside the room, or in centre-line mode (the Lengths select in the toolbar, see [units-and-length-input.md](units-and-length-input.md)) the centre-line length of each wall at the middle of the wall; a wall shared by two rooms is labelled once, by the room with the lower id. Opening gap labels keep their own rule ([openings.md](openings.md)).

- Pan: drag on empty space or on a room (a click on a room selects it). Zoom: mouse wheel in steps of 1.15 around the pointer. The scale is clamped to 0.02 to 2 px/mm. The view fits the project on load.
- Seven tools: Select (V), Wall (W), Door and Window (D, as two toolbar menus that choose the kind), Column (C), Beam (B), Ceiling (S), Measure (M). Escape cancels the tool and then steps the selection back. Switching tools cancels work in progress.
- Measure: two clicks give dx, dy and distance in a readout.

Only the objects and lamps of each room's active design are drawn and hit; in compare mode the compared design of a room is drawn over them as a faint, dashed ghost at the compare opacity, which nothing can click (see [rooms.md](rooms.md)).

Export: the toolbar's Export menu (Project group, desktop only) has Export plan, which downloads the plan as `<project name>-plan.png` or `<project name>-plan.pdf` on A4 or A3. See Export below.

Differences from the PRD: no box selection, and the grid drawing ignores the grid-step setting (the setting only changes snapping). The plan has no middle-button or keyboard pan.

### Export

The export dialog (Export plan) sets the format (PNG or PDF), the paper (A4 or A3), the scale (1:20, 1:50 (default), 1:100, 1:200 or Fit to page), the resolution (150 (default) or 300 dpi) and two extras that are off by default: ceiling heights and lamps. The page is landscape when the drawing is wider than tall, otherwise portrait. The drawing shows, on a white page with a frame:

- room fills with each room's name and area;
- wall footprints, and every opening with its plan symbol (the same leaves, arcs, panel lines and slide arrows as the plan) over a white gap;
- one length label on every wall: in Room face mode the room-side length of each room face inside its room (a wall between two rooms has two faces, one per room, each labelled in its own room), and the centre-line length of any wall that faces no room; in Centre line mode every wall once, at its centre. Vertical walls have vertical labels;
- for each opening, a chain of dimensions along its wall on the side the door does not swing into: the gap from each crossing wall face to the frame, and the width;
- objects ticked "Include in plan export" (and not hidden), only from each room's active design (no compare ghosts): one outline per part footprint, the front line and the object's name;
- with Ceiling heights, each ceiling section as a dashed outline and its height; with Lamps, a symbol per lamp of the active designs (no light, no label);
- under the drawing a scale bar (four segments, a round length up to 50 mm of paper) and a title block: project name, date, scale, paper and orientation, and the length mode.

Nothing from the screen is copied: no grid, selection, drag preview, tool overlay, clearance zone or measure readout. Text sizes and line widths are given in paper mm, so labels are the same size on paper at 1:50 and at 1:100; label offsets from the walls are also paper mm. If the drawing does not fit the paper at the chosen scale, it is drawn at the scale that fits (rounded up to a whole 1:N) and the message says so. The PNG is the page at the chosen dpi (A4 at 150 dpi is 1754 x 1240 px in landscape); a raster over 16384 px on a side or 100 megapixels is reduced, and the message gives the dpi used. The PDF is one page with a MediaBox of A4 (595 x 842 pt) or A3 (842 x 1191 pt), turned for landscape, holding the same raster as a lossless image.

## Data model

- `PlanView {scale, originX, originY, width, height, setSize, zoomAt, panBy, setScale, fit}` and `MIN_SCALE`, `MAX_SCALE` in [viewStore.ts](../../apps/web/src/plan2d/viewStore.ts). Not persisted.
- `PlanPointer {mm, px, target, ctrl, shift, alt, button}` and `PlanTool {down, move, up, dblclick?, cancel, Overlay}` (`cancel` returns true when something was in progress) in [types.ts](../../apps/web/src/plan2d/tools/types.ts).
- `Tool`, `Selection {kind: none|wall|opening|ceiling|room|object|light, ids, partId}` and `planGrid` (0, 10, 50 or 100; default 10) in [uiStore.ts](../../apps/web/src/store/uiStore.ts).
- While `ceilingScope` is set (the Room panel's Draw on plan), `RoomFill` dims every other room; see [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md).
- `compare` and `compareOpacity` in [uiStore.ts](../../apps/web/src/store/uiStore.ts) drive the ghost layer; see [rooms.md](rooms.md).
- Module-level tool state: `useWallTool` (wall.tsx), `useMeasure` (measure.tsx), `useCeilingDraft` (placement.tsx), the `gesture` variable (select.tsx).

## Code map

Web UI:

- [exportPlan.ts](../../apps/web/src/plan2d/exportPlan.ts) - the plan export drawing, pure (no store, React or DOM): `exportedObjects` (ticked, not hidden, not a group shell, in the active design), `exportedLights`, `planBounds` (nodes, wall footprints, exported object footprints, ceilings and, with lamps, lamp extents, plus an optional pad), `wallDimensions` (the label rule above), `openingDimensions` (gap, width, gap through `gapsOf`), `roomLabelPoint` (the room centroid, or a nearby point clear of objects), `buildPlanSvg` (the whole page as an SVG string with inline attributes only, `FONT` sizes in paper mm).
- [paper.ts](../../apps/web/src/export/paper.ts) - `PAPERS`, `PAPER_POINTS`, `PLAN_SCALES`, `PLAN_DPIS`, `layoutPage` (orientation, scale or fit with `fellBack`, the frame and the model-to-paper offset), `fitScale`, `rasterSize` (dpi to pixels with the side and area caps), `scaleBarLength`, `exportFileName` (cleans the name like the `.roomplan` file name).
- [planExport.ts](../../apps/web/src/export/planExport.ts) - `preparePlanExport` (pure: bounds, layout, raster size, SVG, file name and notes), `renderPlanFile` (rasterise, then PNG through `toBlob`, or PDF with the RGB pixels compressed by fflate `zlibSync`). [rasterize.ts](../../apps/web/src/export/rasterize.ts) - `withRaster` (SVG Blob URL, `Image`, canvas, white background; revokes the URL and sets the canvas to 0 x 0 afterwards), `canvasBlob`. [pdf.ts](../../apps/web/src/export/pdf.ts) - `buildImagePdf` (pure, one page, an image XObject with `FlateDecode` or `DCTDecode`, exact xref offsets, an Info dictionary with the title as UTF-16), `rgbaToRgb`.
- [ExportDialog.tsx](../../apps/web/src/app/ExportDialog.tsx), [ExportMenu.tsx](../../apps/web/src/app/ExportMenu.tsx) - the dialog and the toolbar menu; see [app-shell.md](app-shell.md).
- [PlanView.tsx](../../apps/web/src/plan2d/PlanView.tsx) - the SVG (with a second, ghost pass of `ObjectRect` and `LampSymbol` after the lamps while any room compares), `TOOLS` table, `cancelAllTools` (true when any tool had work in progress), `targetOf`, pointer, wheel and double-click wiring, fit on load.
- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `GridLayer`, `RoomFill`, `WallShape`, `OpeningSymbol`, `CeilingShape`, `DimensionLabels` (with `CentreDimension` for centre-line mode), `ObjectRect` (draws only objects shown in their room's design, or with `ghost` only compare ghosts: a `g` with `data-ghost="object"`, `data-testid` `ghost-object-<id>`, class `object-ghost`, the compare opacity as its `opacity` and `pointer-events: none`, and no `data-kind`), `GroupOutline`, `LampSymbol` (the same rule and `ghost` prop, with `ghost-light-<id>`; a lamp ghost has no hit circle or handles; otherwise a `g` with `data-kind="light"` and `data-id`, placed with `translate` and `rotate(-yaw)`, classes `lamp-on`, `lamp-off`, `lamp-selected`; every kind shows a short tick on its front, a spot an aim arrow that lengthens with its tilt, and a selected strip two end handles with `data-kind` `stripEndA` and `stripEndB`, drawn at the strip's own length).
- [viewStore.ts](../../apps/web/src/plan2d/viewStore.ts) - `usePlanView`, `screenToMm`, `mmToScreen`.
- [hitTest.ts](../../apps/web/src/plan2d/hitTest.ts) - `partAtPoint`: part drill-in only.
- [snapping.ts](../../apps/web/src/plan2d/snapping.ts) - plan snap helpers: `snapToGrid`, `nearestNode`, `nearestOnWall`, `snapPlanPoint` (used by the opening, column, beam and ceiling tools and the measure tool's grid fallback), `axisDirection`. `axisLock` is unused. The wall tool uses `snapWallPoint` instead; see [wall-snapping.md](wall-snapping.md).
- [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) - `selectTool`, `selectTarget`, drag threshold, the pending room click, guides overlay.
- [lampDrag.ts](../../apps/web/src/plan2d/lampDrag.ts) - `beginLampDrag`: object-style snapping for lamps, with a drag-store preview (and, for the 3D view, an optional height); `beginStripEndDrag`: stretching a strip by an end handle; see [environment-lighting.md](environment-lighting.md).
- [openingDrag.ts](../../apps/web/src/plan2d/openingDrag.ts) - dragging a door or window along its wall; see [openings.md](openings.md).
- [OpeningGaps.tsx](../../apps/web/src/plan2d/OpeningGaps.tsx) - the gap dimensions of a selected or dragged opening; see [openings.md](openings.md).
- `OpeningSymbol` in [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - one symbol per opening kind (leaves, arcs, panel lines, slide arrows); see [openings.md](openings.md).
- [wall.tsx](../../apps/web/src/plan2d/tools/wall.tsx), [placement.tsx](../../apps/web/src/plan2d/tools/placement.tsx) - wall, opening, column, beam and ceiling tools.
- [measure.tsx](../../apps/web/src/plan2d/tools/measure.tsx) - `measureTool`, `snapMeasure`, `MeasureReadout`.
- [objectDrag.ts](../../apps/web/src/plan2d/objectDrag.ts) - object drags; see [object-snapping.md](object-snapping.md).
- [selectors.ts](../../apps/web/src/store/selectors.ts), [dragStore.ts](../../apps/web/src/store/dragStore.ts) - per-entity hooks and drag previews.
- [selection.ts](../../apps/web/src/objects/selection.ts) - `clickTarget`.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx), [shortcuts.ts](../../apps/web/src/app/shortcuts.ts), [Shell.tsx](../../apps/web/src/app/Shell.tsx) - tool buttons, tool keys, footer hint.

## Key flows

1. Pointer events on the SVG go to the current tool. The tool is read from the store on every event, so a click right after a tool switch is not lost. `toPointer` converts client pixels to mm through `viewStore`.
2. Select: clicking an object selects its group or itself (`clickTarget`); Ctrl toggles; a drag beyond 4 px starts `beginDrag`. Clicking a wall, opening or ceiling selects it (`selectTarget`). Dragging an opening beyond 4 px slides it along its wall and commits once on release ([openings.md](openings.md)). Clicking a lamp selects it (Ctrl toggles); a drag beyond 4 px moves the selected lamps with `beginLampDrag` and commits once on release; Escape during the drag abandons it ([environment-lighting.md](environment-lighting.md)). Clicking empty space clears the selection and starts a pan. Pressing on a room selects nothing yet: on release without a drag the room is selected (Room panel, highlighted fill); once the pointer has moved 4 px the gesture becomes a pan from the press point and the selection is cleared. Ctrl-click on a room does nothing. Double-click on an object drills into the part under the pointer (`partAtPoint`).
3. Wall drawing snap: the wall tool calls `snapWallPoint` on every move and click, with pixel radii. See [wall-snapping.md](wall-snapping.md). Other placement tools still use `snapPlanPoint`: an existing node, then a wall centre line (radius 100 mm), then the grid.
4. Measure: two clicks set a and b; `snapMeasure` snaps to inner room corners within 100 mm, else to the grid. With the grid Off nothing snaps, corners included: the point is the raw position in whole millimetres, as the grid hint says.
5. Fit on load: a subscription on change kind `load` fits the node bounding box.
6. Plan export: Export menu -> Export plan -> the lazy `ExportDialog` (its chunk holds all the export code, so the start-up bundle does not grow) -> Export reads `project` and `derived` from the store once (`getState`, no subscription) and the Lengths setting -> `preparePlanExport` -> `planBounds` -> `layoutPage` -> `rasterSize` -> `buildPlanSvg` -> `renderPlanFile` -> `downloadFile` from [projectFile.ts](../../apps/web/src/app/projectFile.ts). An empty project gets "There is nothing to export yet"; errors and the fall-back and reduced-resolution notes go to the message banner in the dialog.

## Rules and invariants

- One active tool. A tool's `cancel` runs on a tool switch and on Escape.
- Cursor: the plan's `tool-<name>` class (set in `PlanView`) scopes the cursor. Over every plan element, all tools but Select show a crosshair. Select shows move over objects and pointer over walls, openings and ceiling labels; those rules sit under `.plan-svg.tool-select` in [styles.css](../../apps/web/src/styles.css).
- Pointer-to-mm conversion goes only through `viewStore` (`screenToMm`).
- Plan units are mm, y down. Object footprints use `rotate(-yaw)`, and `scale(-1 1)` for the parts of a mirrored object. Selection, dragging and the label work on the whole object: the object group carries `data-kind`, and only the drawn footprints are hit, so a click in the corner of a cylinder's bounding square misses it.
- Hit testing is DOM-based: the nearest element with `data-kind` and `data-id` (`targetOf`), not geometric. Keep those attributes on selectable shapes, and never put them on a compare ghost.
- Each shape decides its own visibility through the per-entity `useObjectView` or `useLightView` hook, so a design switch re-renders only the objects and lamps of that room.
- The wall tool's snap radii are screen pixels ([wall-snapping.md](wall-snapping.md)). The 100 mm radius in `snapPlanPoint` applies to the other placement tools. Both are separate from the object-drag snap distances (see [object-snapping.md](object-snapping.md)).

## Tests

- Wall tool tests are listed in [wall-snapping.md](wall-snapping.md).
- [measure.test.ts](../../apps/web/src/plan2d/tools/measure.test.ts) - `snapMeasure` with the grid Off and on.
- [hitTest.test.ts](../../apps/web/src/plan2d/hitTest.test.ts), [snapping.test.ts](../../apps/web/src/plan2d/snapping.test.ts), [objectDrag.test.ts](../../apps/web/src/plan2d/objectDrag.test.ts).
- [lampDrag.test.ts](../../apps/web/src/plan2d/lampDrag.test.ts), [selectLight.test.ts](../../apps/web/src/plan2d/tools/selectLight.test.ts), [LampSymbol.test.tsx](../../apps/web/src/plan2d/LampSymbol.test.tsx) - lamps in the plan.
- [plan-cursor.spec.ts](../../e2e/plan-cursor.spec.ts) - computed cursor over objects and walls in each tool.
- [plan-footprints.spec.ts](../../e2e/plan-footprints.spec.ts) - circle and L polygon on the plan, and hit testing inside a circle.
- [variants.spec.ts](../../e2e/variants.spec.ts) - only the active design on the plan, and the compare ghost at the slider's opacity with no pointer events.
- [exportPlan.test.ts](../../apps/web/src/plan2d/exportPlan.test.ts) - empty project, bounds (footprints, an exported object outside the walls, an unticked one ignored, lamps only when drawn), every wall labelled (room faces plus free walls; once each in centre-line mode), labels moving into their room, only ticked, visible, active-design objects, the SVG parsed back (walls, rooms, `formatLength` labels, opening chain, title block, no `class` or `<style>`), text size doubling from 1:50 to 1:100, ceilings and lamps only when asked, escaped names, the fall-back note, the room name moved off an object.
- [paper.test.ts](../../apps/web/src/export/paper.test.ts) - paper sizes, orientation, a fitting scale kept and centred, the fall-back, fit to page, raster sizes and caps, scale bar, file names. [pdf.test.ts](../../apps/web/src/export/pdf.test.ts) - header, binary comment, xref offsets, trailer, MediaBox, stream length and content, UTF-16 title, date, DCTDecode. [ExportDialog.test.tsx](../../apps/web/src/app/ExportDialog.test.tsx) - the menu, the plan dialog's defaults, PNG and PDF downloads, the fall-back message, the empty-project message.
- [plan-export.spec.ts](../../e2e/plan-export.spec.ts) - a room with two objects, one unticked: the test hook's SVG omits it and has the wall labels; PNG (signature, IHDR 1754 x 1240 for A4 at 150 dpi, more than two colours) and PDF (`%PDF-`, MediaBox 842 x 595, the xref) through `page.waitForEvent('download')`; the 3D screenshot (see [viewport-3d.md](viewport-3d.md)).
- [DimensionLabels.test.tsx](../../apps/web/src/plan2d/DimensionLabels.test.tsx) - room-side labels, centre-line labels at the wall centre (a shared wall once), and the switch between them.
- [selectRoom.test.ts](../../apps/web/src/plan2d/tools/selectRoom.test.ts), [room-select.spec.ts](../../e2e/room-select.spec.ts) - room selection and the pan rule; see [rooms.md](rooms.md).
- [room-shell.spec.ts](../../e2e/room-shell.spec.ts) - plan coordinates, the measure readout (400 x 350 cm) and dragging a door along its wall, the six opening kinds drawing different symbols, and the gap labels of a selected door.
- [wall-latency.spec.ts](../../e2e/wall-latency.spec.ts), [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts) - plan tools in use.

## Known gaps and decisions

- No box (marquee) selection.
- `GridLayer` uses scale-based steps and ignores `planGrid`.
- Pan only by dragging empty space. Middle-button default is prevented but does nothing.
- Walls cannot be dragged; only typed values change them. Openings can be dragged along their wall.
- `GroupOutline` approximates each member as a square of max(w, d)/2 and ignores rotation.
- The plan is pointer-only: no keyboard cursor or focus order into the SVG.
- Plan export decisions: the PDF holds a raster of the page (lossless, Flate RGB), not vector paths and text, so it needs no new dependency; its text cannot be selected. Both formats draw text in the browser's Helvetica or Arial. Room-side mode labels both faces of a shared wall (one per room), as the plan does; centre-line mode labels it once. A group member is drawn by its own flag, whatever the group's flag says. Labels are not collision-checked beyond moving the room name off objects, so names of small, close objects can overlap. Lamps are symbols only, and the selected or dragged state of anything on screen is ignored. The export runs on the main thread; A3 at 300 dpi is about 17 megapixels, which can pause the page briefly while the PDF compresses.
