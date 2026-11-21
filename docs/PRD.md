# Room Planner 3D — PRD

Nov 6, 2026 · Companion doc: [TECH_SPEC.md](TECH_SPEC.md)

## Overview

Room Planner 3D is a browser app for planning a real room at true scale: draw the floor plan, place furniture and fixtures with exact dimensions, apply photo textures of real materials, and preview the room under different light. Phase 1 ships as a free static site; phase 2 adds photo-to-3D object creation through a converter running on the owner's own computer.

**Problem.** Existing room planners either lack exact measurements, can't use photos of the actual materials, or make adding custom objects slow. Planning decisions (will the sofa fit, does this tile look right at night) end up guessed.

**Goals**

- Every wall, ceiling section and object is accurate to 1 mm in the model and displayed in cm.
- A new custom object can be created and placed in under 2 minutes.
- Uploaded material photos tile at their real-world size and react correctly to the app's light presets.
- The 3D view stays smooth on low-end devices through a 1–5 quality setting.

**Non-goals (v1)**

- Accounts, cloud sync, sharing links or multi-user editing.
- Structural or electrical engineering calculations, cost estimation, or construction drawings.
- Phone LiDAR/AR room scanning.
- A built-in commercial furniture catalog.

## Users and use cases

The primary user is the owner, planning their own rooms on a desktop browser, with tablet and phone as secondary devices for viewing, light edits and photo capture.

1. Measure a room and recreate it, including ceilings at different heights.
2. Check whether a piece of furniture fits before buying it, using its listed W × D × H.
3. Build a custom item (cabinet, shelf, bed frame) from parametric parts and tweak each part.
4. Photograph a real tile, wood or fabric, calibrate it, and see it on the floor, wall or sofa at true scale.
5. Compare how the room looks in daylight, warm evening lamps and dim moonlight.
6. Reuse saved items across several rooms and projects.
7. (Phase 2) Photograph a real object and turn it into a correctly sized 3D model.

## Phasing

The app ships in two phases: phase 1 is the complete planner as a free static site with no backend; phase 2 adds photo-to-3D objects through a converter running on the owner's own computer.

| | Phase 1: static site | Phase 2: local converter |
| --- | --- | --- |
| Scope | Room builder, parametric and imported objects, item library, textures and calibration, lighting, quality slider, history, variants, export | Photo-to-3D object creation, reference-object sizing |
| Runs on | Any modern browser | Browser + owner's computer with a GPU |
| Hosting cost | Free (GitHub Pages or Cloudflare Pages) | Free (own hardware and electricity) |
| Data leaves device | Never | Photos go only to the owner's converter |
| Exit criteria | All phase 1 acceptance checks pass; a real room is fully planned in the app | A photographed object becomes a correctly sized, textured library item |

Phase 2 is designed as a pluggable converter: the app talks to it through a small, documented API, so a cloud converter could replace it later without app changes.

## Room builder

Rooms are drawn as one floor plan in a 2D editor and extruded to 3D automatically; the 2D and 3D views always show the same model. v1 covers right-angle walls and flat ceilings; angled walls and sloped ceilings follow in v2.

**2D plan editor**

- Draw a whole floor (apartment or house) on a grid with snapping (1 cm, 5 cm, 10 cm, off). Typing a length while drawing sets it exactly.
- Rooms share walls: a wall between two rooms is one wall with two faces, each with its own material. Moving it resizes both rooms. Drawing a dividing wall splits a room in two.
- Typed lengths measure the inner (room-side) face, matching a tape measure; thickness (default 10 cm) grows outward.
- Corners are 90° in v1; any angle arrives in v2.
- Live dimension labels on every wall, plus a measure tool for any two points.
- Doors and windows: swing door (hinge left/right, opens in/out), sliding door, double door, fixed, casement and sliding windows, each with width, height, sill, offset, and frame size. Door swing arcs show in 2D and count in clearance checks.
- Columns and beams snap to walls and ceiling and count in collision checks.
- Skirting and crown moulding per wall face, with height, depth and material.
- Units: metric only (cm/m). Internally everything is stored in millimetres.
- Single floor level in v1; the data is ready for more storeys later.

**Ceiling sections**

- The ceiling is split into one or more flat sections, each drawn as a polygon over the plan with its own height (e.g. 270 cm living area, 240 cm over the kitchen).
- The step between two sections renders as a vertical face (bulkhead).
- A section's height shows as a label in 2D and as a height gauge in 3D.
- Sloped and multi-pitch sections: v2.

**Acceptance**

- [ ] A 400 × 350 cm room drawn by typed lengths measures exactly 400 × 350 cm on its inner faces with the measure tool.
- [ ] Two rooms sharing a wall both resize when that wall is moved 20 cm.
- [ ] An L-shaped room with two ceiling sections (270 cm and 240 cm) renders with a clean bulkhead and no gaps.
- [ ] Editing a wall length in 2D updates the 3D view within 100 ms.

## Objects

Every object has a true W × D × H in cm, whatever its source, and that size is the single source of truth for fit checks.

**Parametric objects (phase 1)**

- Primitives: box, cylinder, L-shape, panel, wedge.
- An object is a group of parts (e.g. a cabinet: carcass, 2 doors, 4 legs, top). Click selects the object, double-click selects a part, and a parts tree lists every part.
- Each part has resize rules per axis (stretch or keep size, anchored to a side), so widening a cabinet stretches the top while legs stay 5 cm and doors split the new width.
- Ctrl/Cmd + click selects several objects; Ctrl/Cmd + G groups them.
- Rotation in 1°, 15° or 90° steps; lock, hide, duplicate, mirror.
- Placement helpers, each with its own on/off toggle: surface snap, edge snap, alignment guides, grid snap, clearance zones (required free space such as 60 cm in front of a wardrobe), and collision warnings. Holding Alt while dragging turns them all off.
- Every object has an "Include in plan export" checkbox.

**Imported 3D models (phase 1)**

- Import GLB/glTF. On import the user enters the real W × D × H, or one known dimension and scales proportionally. Other formats are converted to GLB first.
- Models over 100k triangles are flagged, with an option to simplify on import.

**Custom item library (phase 1)**

- Save any object or group as a library item with name, category, tags and thumbnail.
- Library items are shared across all projects; placed copies are linked (follow edits) or detached.

**Photo-to-3D objects (phase 2)**

- One main photo plus up to 4 optional extra angles.
- Background is removed automatically; the user previews the cut-out and fixes it with a brush.
- A fast draft mesh returns in under a minute; a "High quality" pass can be run afterwards and swaps in when done.
- Size: the user taps the 4 corners of a reference object in the photo (A4 sheet or credit card) for an estimate; typed W × D × H always overrides it.
- A review screen sets upright rotation, front direction and size, then Accept, Retry or Discard before the item reaches the library.

**Acceptance**

- [ ] A 200 × 90 × 85 cm sofa imported as GLB shows exactly those dimensions after typing them.
- [ ] Widening a 5-part cabinet from 80 to 120 cm keeps its legs 5 cm wide at the corners.
- [ ] With all placement helpers toggled off, an object moves freely with no snapping.
- [ ] A linked library item placed in two projects updates in both when edited.

## Textures and calibration

Uploaded photos become real-scale materials through a calibration popup; light is calibrated manually against a neutral reference, which is accurate enough for the proof-of-concept stage.

**Upload**

- JPG, PNG, WebP, HEIC; up to 4096 px on the long side (larger images are downscaled).
- A texture can be applied to a wall face, floor, ceiling section, a whole object or a single part.

**Calibration popup** — opens on every upload, with a live before/after preview on a sample surface:

| Control | What it does |
| --- | --- |
| Perspective | Drag 4 corner points onto the material in the photo; the app flattens it to a straight-on view. |
| Scale / size | Enter the real size of the flattened area (e.g. one tile = 60 × 60 cm) or draw a line over a known length. Sets repeat size. |
| Neutral light | Eyedropper on an area that is white or grey in reality removes the colour cast; exposure slider sets brightness. |
| Even out (optional) | Strength slider that flattens large brightness gradients; off by default. |
| Hue / saturation | Sliders. |
| Seamless | Blends tile edges so repeats show no seams. |
| Relief | Fake depth from the photo so grout, grain and weave catch light (skipped at quality levels 1–2). |
| Roughness | Matte ↔ gloss slider. |

- The material library starts empty and holds only the user's calibrated materials.
- A solid colour (hex/RGB) can be used for painted walls without a photo.
- The original photo is kept, so calibration can be reopened and redone.
- Photograph materials in even, indirect light: manual calibration fixes colour cast and brightness, not hard shadows or glare.

**Acceptance**

- [ ] A photo of a 60 × 60 cm tile, calibrated, shows exactly 6 tiles across a 360 cm floor.
- [ ] A photo shot under yellow indoor light, calibrated with the eyedropper, looks white under the Day light preset and warm under the Warm preset — not doubly yellow.

## Lighting

Light comes from placeable Sources (windows and lamps), each with a colour-temperature preset, plus a global mood that sets ambient light for the whole room.

**Sources**

- Window source: attached to a window; sun and moon follow their real path from the project's location (e.g. Bangkok), the plan's north direction, and a date/time slider.
- Lamp sources: ceiling, pendant, wall, floor and table lamps, spotlights, LED strip. Placed like objects.
- Each source has: preset, brightness, on/off, and for lamps the beam angle.
- Shadow-casting lights are capped by quality level (1 / 2 / 4 / 8 / all); the rest still light the room.
- Cameras: orbit, top-down, and walk mode at eye height.

**Temperature presets** (per source; a custom Kelvin slider 1800–10000 K is also available)

| Preset | Colour temperature | Typical use |
| --- | --- | --- |
| Warm light | ~2700 K | Bedroom and living room lamps |
| Day light | ~5000 K | Neutral daylight, work areas |
| Cool day light | ~6500 K | Overcast sky, cool LED |
| Moon | ~4100 K, blue-shifted, very low brightness | Night through a window |

**Global mood**

- Day: full ambient light.
- Evening: reduced ambient, lamps dominate.
- Dim / Night: ambient cut to near zero; only Moon window sources and lamps that are switched on light the room.

**Render quality slider (1–5)** — one setting in the toolbar, remembered per device. The app suggests a starting level from a quick device check on first load.

| Level | Shadows | Indirect light | Render resolution | Target device |
| --- | --- | --- | --- | --- |
| 1 | Main light only, low-res | Flat ambient | 50% | Old phones, low-end laptops |
| 2 | All sources, low-res | Flat ambient | 75% | Mid phones, integrated graphics |
| 3 | All sources, soft | Screen-space ambient occlusion (low) | 100% | Typical laptops |
| 4 | All sources, soft, high-res | Screen-space ambient occlusion + reflections | 100% | Gaming laptops, recent Macs |
| 5 | High-res soft shadows | Progressive path-traced preview (still-image mode) | 100%+ | Desktop GPUs, final renders |

**Acceptance**

- [ ] Switching a lamp from Warm to Cool day light updates the view within 1 frame at levels 1–4.
- [ ] Level 1 holds 30 fps or better in a 30-object room on a 5-year-old mid-range phone.
- [ ] Dim / Night with one Moon window and no lamps shows a dark, blue-tinted room with visible window light on the floor.
- [ ] Moving the time slider from 8:00 to 17:00 moves the sunlight patch across the floor as the real sun would for the project's location.

## History, variants and export

Every change is recorded in a readable history, each room can hold several design ideas, and the whole project can be exported as one file.

**History log**

- A panel lists every change, newest first and grouped by day like browser history, e.g. `Sofa · Color (#ffffff → #006994)`.
- Entries follow the object, not its name: after renaming "Sofa" to "Grey sofa", older entries show the new name, with the old one on hover.
- Each entry can revert just that change (when no later change depends on it) or restore the whole project to that point; both are logged and undoable.
- Ctrl/Cmd + Z undo works across reloads.

**Room design variants**

- Each room can have several design variants (Design A, B, …). Walls, windows and ceilings are shared; furniture, lamps and surface materials belong to a variant.
- Compare mode overlays one variant on another with an opacity slider, in 2D and 3D.

**Export**

- Save / Export writes the whole project as one zip file with all assets, materials, calibration settings and config, for backup or moving to another machine; the same file imports back.
- PNG screenshot of the current view at 1080p, 4K or custom size.
- 2D floor plan as PNG or PDF with every dimension labelled, showing only objects ticked "Include in plan export".
- Storage use shown in settings; warning at 80% and a reminder to export if no backup in 7 days.

**Acceptance**

- [ ] Changing a sofa's colour logs `Sofa · Color (#ffffff → #006994)`, and reverting the entry restores #ffffff.
- [ ] Compare mode at 50% opacity shows both variants of the bedroom at once.
- [ ] An exported project, imported on another computer, matches the original exactly.

## Data, storage and architecture

Phase 1 is a static web app with no backend: the browser holds the whole scene model and stores it locally; phase 2 adds one optional service on the owner's own computer.

```mermaid
flowchart TB
  host["Static host (free)<br/>GitHub Pages or Cloudflare Pages"]
  subgraph browser["Your browser (phase 1)"]
    plan["2D plan editor<br/>walls, ceilings, doors, windows"]
    view["3D viewport<br/>objects, lights, quality 1–5"]
    cal["Calibration<br/>scale, light, hue, perspective"]
    scene["Scene model<br/>single source of truth; every size in mm"]
    store["Browser storage<br/>IndexedDB: projects, library, materials; export file"]
    plan --> scene
    view --> scene
    cal --> scene
    scene --> store
  end
  conv["Converter (phase 2)<br/>runs on your own computer<br/>private HTTPS tunnel<br/>image-to-3D model on GPU"]
  host -- "serves the app files once, then works offline" --> browser
  cal <--> conv
```

The scene model is the only place sizes live; the 2D editor, 3D view and calibration all read and write it, so the two views can never disagree.

**Data model (summary)**

- Project → Level → wall graph (nodes and shared walls) → Rooms (detected from closed walls), Openings, Ceiling sections.
- Room → design Variants → Objects, lamps and surface materials.
- Object → Parts (each with shape, size, position, rotation, resize rules, material).
- Library: Items (saved objects) and Materials (calibrated textures with original photo and settings), shared across projects.
- History: every change with its before/after values, stored per project.
- Settings: snapping and helper toggles, quality level, location and north direction, converter address and token.

**Suggested stack**

- TypeScript, Vite, React; three.js via React Three Fiber for 3D; an SVG/canvas layer for the 2D plan.
- IndexedDB (via Dexie) for projects and binary assets; persistent-storage permission requested on first save.
- Web Workers for texture processing (perspective, neutralize, compression) so the UI never freezes.
- Installable PWA for offline use; hosted free on GitHub Pages or Cloudflare Pages.
- Phase 2 converter: Python service (e.g. FastAPI) wrapping an open-source image-to-3D model, chosen after testing on the owner's GPU.

**Remote converter access.** The app reaches the converter on the owner's PC over the internet from any device (phone, laptop, another network). Requirements:

- **Secure address.** Browsers block plain-HTTP calls from an HTTPS site, so the converter is exposed only through an HTTPS tunnel; no router port is opened. Chosen: Tailscale private network, so only the owner's signed-in devices can reach the PC at all. The converter runs in Docker on the Windows PC (8 GB NVIDIA GPU) and starts with Windows.
- **Authentication.** Every request carries a secret access token set in the app's settings; requests without it are rejected.
- **Narrow API.** The converter exposes only: health check, submit photos, job status, download result. It never runs arbitrary commands or reads other files on the PC.
- **Limits.** Max upload size per job (e.g. 50 MB), one job at a time, results deleted from the PC after download or after 24 h.
- **Status in the app.** Settings shows converter online/offline, GPU busy/idle and queue length; photos are queued in the browser while the PC is off.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Accuracy | Geometry stored in integer millimetres; no rounding drift after repeated edits. |
| Performance | Reference project of 10 rooms and 300 objects: opens in ≤ 2 s on the Windows PC, ≤ 3 s on the MacBook, ≤ 6 s on phone; 60 fps while orbiting on PC and MacBook, 30 fps on phone. |
| Memory | Textures auto-compressed and capped by quality level; projects up to 1 GB of assets; warning at 80% of browser storage. |
| Browsers | Latest Chrome, Edge, Safari, Firefox; WebGL 2 required, WebGPU used when available. |
| Devices | Full editing on Windows PC and MacBook. Phone and tablet: walk-through, lights, variants, time of day, move/rotate/recolour objects, and photo capture; wall drawing, part editing and calibration are desktop-only. |
| Offline | Works offline after first load (installable web app). |
| Data safety | Autosave on every change; undo and history survive reloads; full-project zip export with a weekly reminder. |
| Privacy | Phase 1 sends no data anywhere. Phase 2 sends photos only to the user's own converter. |
| Accessibility | Keyboard shortcuts for all editing actions; every dimension can be typed, not only dragged. |

## Milestones, open questions and risks

Milestones run in this order; each ends with a usable build. No dates are set yet.

1. **M1 Room shell** — floor plan with shared walls, doors/windows, columns, beams, skirting, flat ceiling sections, 3D extrusion, save/load.
2. **M2 Objects** — parametric parts with resize rules, multi-select and grouping, placement helpers with toggles, GLB import with real-size scaling.
3. **M3 Materials** — upload, calibration popup, colour fill, material library.
4. **M4 Lighting** — sources, presets, real sun/moon path, global mood, cameras, quality slider 1–5.
5. **M5 History, variants and polish** — history log, room variants with compare, item library, project zip export, PNG and plan export, offline install, performance pass. Phase 1 release.
6. **M6 Photo-to-3D** — first, benchmark 2–3 candidate models on 5 real furniture photos on the 8 GB GPU and pick the draft and high-quality models; then build the Docker converter, Tailscale access, background cut-out, reference sizing and review screen. Phase 2 release.
7. **v2** — angled walls and sloped ceilings.

All open questions are resolved; details are in [TECH_SPEC.md](TECH_SPEC.md).

**Risks**

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Light neutralization can't fully remove strong shadows or glare | Textures look patchy under presets | Guide the user to shoot in even, indirect light; optional even-out slider; AI de-lighting as a later upgrade |
| Browser storage cleared or full | Lost projects | Persistent-storage request, autosave, warnings, regular export prompts |
| Photo-to-3D quality varies by object | Unusable meshes for shiny, thin or transparent items | Typed size always wins; allow replacing mesh with parametric parts |
| Quality level 5 too heavy for most devices | Slow or crashing tab | Still-image mode only; auto-drop a level if frame time spikes |
| Converter computer off or unreachable | Phase 2 feature unavailable | Clear status indicator; queue photos and convert when it comes back |
