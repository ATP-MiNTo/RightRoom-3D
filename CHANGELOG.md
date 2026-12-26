# Changelog

All notable changes to RightRoom-3D are listed here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Versioning: [semver](https://semver.org/). The version lives in the `VERSION` file at the repo
root. It stays `0.x` until every item of the current milestone is done, then it becomes `1.0.0`.
A new feature batch raises the minor number (0.4.0 to 0.5.0); a fix-only release raises the patch
number (0.4.0 to 0.4.1). The saved-project `schemaVersion` is separate and changes only when the
stored data shape changes. See [docs/features/versioning.md](docs/features/versioning.md).

## [Unreleased]

### Added

- Production start scripts and a `homebase.json`, so HomeBase can list, update and start the app.
  `scripts/start.sh`, `start.command` and `start.cmd` run `scripts/start.mjs`, which installs and
  builds only when the source changed and serves the build with `vite preview` on `127.0.0.1`,
  with `--port N` and `--no-browser`. They never run git. See
  [docs/features/start.md](docs/features/start.md).
- Top and Walk cameras next to Orbit, picked with the Orbit, Top and Walk buttons over the 3D view
  (also on phones). Top looks straight down on the whole plan, the right way up as in the 2D
  plan, and pans and zooms; objects and lamps can still be moved there. Walk stands you at eye
  height (1.6 m) in the middle of the largest room: drag to look around, and walk with W, A, S, D
  or the arrow keys while the pointer is over the view (Shift goes faster), or hold the on-screen
  arrows on a touch screen. Walls stop you and doors let you through. The camera is not saved
  with the project. [#30](https://github.com/ATP-MiNTo/RightRoom-3D/pull/30)
- Ambient occlusion in the 3D view from quality level 3: room corners, the joints between walls
  and floor and the floor around furniture darken softly, so a room reads with more
  depth. Level 3 uses a light, half-resolution version with FXAA smoothing; levels 4 and 5 use a
  sharper full-resolution version with SMAA. Levels 1 and 2 look and run as before.
  [#31](https://github.com/ATP-MiNTo/RightRoom-3D/pull/31)
- The 3D view now keeps itself smooth: when frames take over 50 ms on average for 2 seconds, the
  quality level in use drops by one for the session and a notice over the view says so, with a
  button to keep the higher level. The Quality select keeps showing your choice and marks it as
  lowered; choosing a level clears the drop. On first load with no level stored, a quick device
  check picks a start level (1 for software rendering, 2 for phones and devices with four cores or
  fewer, otherwise 3). [#32](https://github.com/ATP-MiNTo/RightRoom-3D/pull/32)
- Reflections on glossy surfaces in the 3D view at quality levels 4 and 5: set a library
  material towards Gloss on its roughness slider and the floor, wall or furniture it is applied
  to faintly mirrors the lit room and lamps, more at low viewing angles. Only what is on screen
  can be reflected. Matte surfaces, which is every surface by default, look as before, and levels
  1 to 3 are unchanged. [#41](https://github.com/ATP-MiNTo/RightRoom-3D/pull/41)
- A History log (the Log button after Redo, desktop only) lists every change, newest first and
  grouped by day. Each row can Revert just that change, when no later change touched the same
  data (otherwise the button is disabled and names the later change), or Restore the whole
  project to the point right after it. Both are recorded as new changes, so they can be undone.
  [#33](https://github.com/ATP-MiNTo/RightRoom-3D/pull/33)
- Each room can hold several designs (Design A, B, ...). Walls, windows and ceilings are shared;
  furniture, lamps and the floor and wall materials belong to a design. The Room panel switches,
  adds, duplicates, renames and deletes designs (all undoable), and only the active design shows
  in the plan and the 3D view. Compare mode draws another design of the room over the active one,
  see-through, with an opacity slider (50% by default), in 2D and 3D; it is not saved. On a phone
  the sidebar switches and compares designs per room.
  [#35](https://github.com/ATP-MiNTo/RightRoom-3D/pull/35)
- The item library is easier to manage: items can be renamed, given tags and deleted (after a
  confirmation; copies already placed keep their shape and become independent objects, in the
  open project at once and in other projects when they are next opened). The Library panel has a
  search box (name, category and tags) and a category filter, lists items by name in a scrolling
  list, and shows a small top-down thumbnail of each item drawn when it is saved. A group can be
  saved as one library item, which places as one object matching the group (members must be
  upright and turned in steps of 90 degrees). [#36](https://github.com/ATP-MiNTo/RightRoom-3D/pull/36)
- A project can be exported as one `.roomplan` file (Export in the Projects dialog, desktop only)
  and imported again, on this or another computer, with Import beside New project. The file holds
  the project, the library items and materials it uses (with their calibration settings) and every
  model, thumbnail, photo and texture they need. History is not included: an imported project
  starts with an empty history. Files from a newer app version, damaged files and files that are
  not `.roomplan` are refused with a message, and nothing is written. Library items and materials
  that already exist with the same content are reused; ones that differ are added as copies, and
  a project whose id is already used is added as a new project.
  [#37](https://github.com/ATP-MiNTo/RightRoom-3D/pull/37)
- The plan can be exported as a PNG or PDF (Export, then Export plan, in the toolbar; desktop
  only) on A4 or A3, at 1:20, 1:50, 1:100, 1:200 or fitted to the page, at 150 or 300 dpi. It
  shows rooms with names and areas, walls, doors and windows with their symbols, a length on
  every wall (room face or centre line, as the Lengths setting shows), the gaps and width of each
  opening, the objects ticked "Include in plan export" from each room's active design, and
  optionally ceiling heights and lamps, with a scale bar and a title block. A drawing too big for
  the paper at the chosen scale is fitted, and the message says so. Export view saves the 3D view
  as a PNG at 1920 x 1080, 3840 x 2160 or a custom size, without selection outlines, and with
  the same ambient occlusion and reflections as the view shows at its quality level.
  [#38](https://github.com/ATP-MiNTo/RightRoom-3D/pull/38)
- The Projects dialog has a Storage section: how much space the app uses of what the browser
  allows (for example "Using 12.3 MB of 4.2 GB (0.3%)") with a thin meter, whether the browser
  granted persistent storage, and the date of the last backup. At 80% of the allowance a notice
  on the desktop advises exporting backups and deleting unused projects and materials; it can be
  dismissed for the session. When the last `.roomplan` export from this browser is more than 7
  days old, a reminder offers Export… and Remind me tomorrow. The phone sidebar shows the usage
  as one line. [#39](https://github.com/ATP-MiNTo/RightRoom-3D/pull/39)
- The app can be installed from the browser and works offline after the first load: a service
  worker keeps a copy of the whole app, including the 3D view, the maker and the decoders, and
  projects stay in the browser as before. The app has its own icon and name ("Room Planner 3D").
  When a new version is ready, a notice on the desktop (and a line in the phone sidebar) offers
  Reload, which saves your changes first; the app never reloads by itself. After the first install
  a short message says the app is ready for offline use.
  [#40](https://github.com/ATP-MiNTo/RightRoom-3D/pull/40)
- A performance check for large projects: a generated reference project (10 rooms, 300 objects,
  5000 history entries), an end-to-end spec that records the open time, draw calls, orbit frame
  time and wall-edit latency, and `pnpm perf:profile` for the store-side timings.
  [#42](https://github.com/ATP-MiNTo/RightRoom-3D/pull/42)
- A desktop app for Windows, macOS (Apple Silicon) and Linux. Exports are saved to the Downloads
  folder, and its projects are kept apart from the browser's (move them with a `.roomplan` file).
  On Windows and macOS an update button in the app shows what is new in a release, downloads it
  with a progress bar and installs it now or at the next start, with a daily check that can be
  switched off. The Windows installer says when it cannot write to the folder you picked and lets
  you choose another. [#49](https://github.com/ATP-MiNTo/RightRoom-3D/pull/49)

### Changed

- Large imported models are much cheaper to light: their shadows are drawn from a simplified copy
  (the model you see stays at full detail), and selecting something no longer redraws the shadows.
  The shadows of a heavy model appear a moment after the model, once that copy is ready. Heavy
  double-sided models also lose the dark striped shadow they cast on themselves, so they look a
  little brighter. [#48](https://github.com/ATP-MiNTo/RightRoom-3D/pull/48)
- The whole interface is tidied up: one size for buttons and fields, form rows whose labels,
  boxes and units line up (also in the narrow floating Properties), a toolbar in two fixed rows
  with icons that no longer wraps by accident, and dialogs with a title and a Close button at the
  top. Nothing changes in how things work or in saved projects.
  [#50](https://github.com/ATP-MiNTo/RightRoom-3D/pull/50)
- Orbiting the 3D view of a furnished project is smoother: furniture parts with the same look are
  drawn together in one batch instead of one at a time, and shadows are redrawn only when
  something in the scene changes, not when only the camera moves. On the reference project a
  frame needs about 85 draw calls instead of about 7,000. The picture is unchanged.
  [#42](https://github.com/ATP-MiNTo/RightRoom-3D/pull/42)
- CI runs the end-to-end tests in three parallel jobs, and the specs that check no rendering run at
  quality 1, so a pull request's checks finish in about half the time.
  [#46](https://github.com/ATP-MiNTo/RightRoom-3D/pull/46)

### Fixed

- The app builds again on macOS and Windows: two source files whose names differed only in case are now distinct, and a check fails on any such pair. [#45](https://github.com/ATP-MiNTo/RightRoom-3D/pull/45)
- The Opacity slider changes how a window pane looks again. With the Environment light on, a
  pane in the sun shadowed itself in dark bands, so it looked about the same at every opacity;
  now it turns steadily more solid from 0 to 100 percent at every quality level.
  [#44](https://github.com/ATP-MiNTo/RightRoom-3D/pull/44)
- Daylight through a semi-opaque window is now an evenly dimmed patch with soft edges instead of
  a rough screen-door pattern on the floor, at every quality level. The amount of light still
  falls in proportion to the opacity, and clear and solid windows look as before.
  [#44](https://github.com/ATP-MiNTo/RightRoom-3D/pull/44)

## [0.5.1] - 2026-11-19

### Changed

- With the Environment light on, daylight now comes only from the sun, or at night the moon, at
  its real position. It enters only the windows that face it, at the sun's angle, as a
  window-shaped patch with a soft rim; a window facing away from the sun, or one in an interior
  wall, gets none. The per-window sky light, a point of light at the window's centre, is removed.
  A window's opacity dims the light it lets in.
  [#27](https://github.com/ATP-MiNTo/RightRoom-3D/pull/27)

### Fixed

- Window opacity now dims daylight gradually instead of cutting it off at 50 percent. The light a window lets in falls smoothly from full at 0 percent to none at 100 percent, for the sun, the moon and lamps.

## [0.5.0] - 2026-11-19

### Added

- An Environment light checkbox in the Lighting menu. On, only the sun, moon and sky light through windows in exterior walls lights a room, so a room with no such window and no lamp on is dark. Off, the scene has a fixed baseline light. The sun controls (mood, time, date) can fold into an Environment Light menu beside Lighting. [#23](https://github.com/ATP-MiNTo/RightRoom-3D/pull/23) [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- A simple brass knob on both faces of every door leaf. On a swing door it sits on the side opposite the hinge and moves when the Hinge setting changes; a double door has one on each leaf at the meeting edge, and a sliding door a handle on the leading edge of each sliding panel. [#25](https://github.com/ATP-MiNTo/RightRoom-3D/pull/25)
- An Opacity slider for windows, from 0 percent (clear, as before) to 100 percent (solid). It makes the pane more opaque, dims the daylight the window lets in, and from 50 percent also blocks the sun and moon. [#25](https://github.com/ATP-MiNTo/RightRoom-3D/pull/25)
- A phone sidebar, opened by a hamburger button, with the Environment light, mood, time and date controls, the theme, L.Quality, the site in use, and at the bottom the view-only note and the app version. The first time it opens it picks the nearest preset site from the device position; the position itself is never stored. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24) [#26](https://github.com/ATP-MiNTo/RightRoom-3D/pull/26)
- App version file (`VERSION`), this changelog, the version checks and a small version line at the bottom right of the app. [#21](https://github.com/ATP-MiNTo/RightRoom-3D/pull/21)

### Changed

- The Door, Window and Object toolbar items are hover menus like Lighting: Door and Window list their kinds and start the tool, and Object holds Box, Cylinder, L-shape, Panel, Wedge, Cabinet, Shelf, Import GLB and Library. The Opening type select is gone. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- Choosing a mood also moves the time to its preset on the site's clock (Day 08:00, Evening 18:00, Night 22:00), and the mood switch sits above the time. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- The Sun or Moon label sits on the Mood row after a bar (`Mood [Day][Evening][Night] | Sun`), and the "Sun controls" button left behind when the overlay is folded is gone (the Environment Light menu's "Show over the 3D view" brings it back). [#26](https://github.com/ATP-MiNTo/RightRoom-3D/pull/26)
- The phone view has no overlay on the 3D view; the Settings header of its sidebar closes it and the separate Close button is gone. [#26](https://github.com/ATP-MiNTo/RightRoom-3D/pull/26)

### Fixed

- Windows no longer look lit from inside: glass now receives shadows. [#23](https://github.com/ATP-MiNTo/RightRoom-3D/pull/23)
- Thin bright lines along wall edges, corners and around windows: wall pieces are merged and stitched, and wall ends overlap their neighbour by 2 mm. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- An object's shadow no longer starts a few millimetres away from its base. The cause was the shadow biases: the sun's normal bias slid the floor lookup along the floor by `normalBias / tan(elevation)`, and the depth bias on spot, point and window lights grows with the square of the distance (about 25 mm at three metres). The biases are now 0 or tiny, the sun's shadow camera is fitted to the scene's extent in the light's view instead of a sphere, and a test checks the floor next to a box base is dark. [#26](https://github.com/ATP-MiNTo/RightRoom-3D/pull/26)

## [0.4.1] - 2026-11-19

### Added

- A strip light length field. [#19](https://github.com/ATP-MiNTo/RightRoom-3D/pull/19)
- Lamps can be moved in 3D, snapped to the ceiling and aimed (spot lights).
  [#19](https://github.com/ATP-MiNTo/RightRoom-3D/pull/19)

### Fixed

- The pendant light now hangs and lights correctly. [#19](https://github.com/ATP-MiNTo/RightRoom-3D/pull/19)

### Changed

- Lamp brightness is set in lumens. [#19](https://github.com/ATP-MiNTo/RightRoom-3D/pull/19)
- One Lighting menu in the toolbar replaces the separate lighting controls.
  [#19](https://github.com/ATP-MiNTo/RightRoom-3D/pull/19)
- Phones get a view-only layout. [#19](https://github.com/ATP-MiNTo/RightRoom-3D/pull/19)

## [0.4.0] - 2026-11-18

### Added

- Lamps, sun and moon lighting from the site, mood presets and render quality levels.
  [#18](https://github.com/ATP-MiNTo/RightRoom-3D/pull/18)

## [0.3.0] - 2026-11-18

### Added

- Material library and colour fill. [#15](https://github.com/ATP-MiNTo/RightRoom-3D/pull/15)
- Apply materials to walls, floors, ceilings, objects and parts.
  [#16](https://github.com/ATP-MiNTo/RightRoom-3D/pull/16)
- Photo upload, calibration popup and real-scale textures.
  [#17](https://github.com/ATP-MiNTo/RightRoom-3D/pull/17)

## [0.2.1] - 2026-11-18

### Added

- Centre-line wall length mode. [#13](https://github.com/ATP-MiNTo/RightRoom-3D/pull/13)

### Fixed

- Typed wall lengths stay exact at notches. [#13](https://github.com/ATP-MiNTo/RightRoom-3D/pull/13)
- L-shaped rooms close when their walls are typed.
  [#13](https://github.com/ATP-MiNTo/RightRoom-3D/pull/13)

## [0.2.0] - 2026-11-08

### Added

- Opening kinds and gaps, room select and rename, ceiling edits, object swivel, tilt, pivot and
  elevation, moving objects in 3D, per-face skirting and crown sizes, the Items tab and a simple
  3D maker. [#11](https://github.com/ATP-MiNTo/RightRoom-3D/pull/11)
- History menu with change details and times. [#12](https://github.com/ATP-MiNTo/RightRoom-3D/pull/12)

## [0.1.1] - 2026-11-08

### Changed

- The e2e build uses a Vite mode, so it runs on Windows.
  [#10](https://github.com/ATP-MiNTo/RightRoom-3D/pull/10)

### Fixed

- Fixes for openings, objects, the library, walls and the build.
  [#9](https://github.com/ATP-MiNTo/RightRoom-3D/pull/9)

## [0.1.0] - 2026-11-07

### Added

- Room shell and objects. [#2](https://github.com/ATP-MiNTo/RightRoom-3D/pull/2)
- Wall snapping. [#3](https://github.com/ATP-MiNTo/RightRoom-3D/pull/3)
- Draggable dividers. [#4](https://github.com/ATP-MiNTo/RightRoom-3D/pull/4)
- Property hints. [#5](https://github.com/ATP-MiNTo/RightRoom-3D/pull/5)
- Light, dark and auto theme. [#6](https://github.com/ATP-MiNTo/RightRoom-3D/pull/6)
- Wall thickness side. [#7](https://github.com/ATP-MiNTo/RightRoom-3D/pull/7)
- Layout modes. [#8](https://github.com/ATP-MiNTo/RightRoom-3D/pull/8)
