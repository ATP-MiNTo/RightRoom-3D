# Changelog

All notable changes to RightRoom-3D are listed here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Versioning: [semver](https://semver.org/). The version lives in the `VERSION` file at the repo
root. It stays `0.x` until every item of the current milestone is done, then it becomes `1.0.0`.
A new feature batch raises the minor number (0.4.0 to 0.5.0); a fix-only release raises the patch
number (0.4.0 to 0.4.1). The saved-project `schemaVersion` is separate and changes only when the
stored data shape changes. See [docs/features/versioning.md](docs/features/versioning.md).

## [Unreleased]

### Fixed

- An object's shadow no longer starts a few millimetres away from its base. The cause was the shadow biases, not the object or the floor: the sun's normal bias slid the floor lookup along the floor by `normalBias / tan(elevation)`, and the depth bias on spot, point and window lights is a step in hyperbolic depth that grows with the square of the distance (about 25 mm at three metres), leaving a lit strip between the box and its shadow. The biases are now 0 or tiny, the sun's shadow camera is fitted to the box's extent in the light's view instead of a sphere, and a test checks the floor next to a box base is dark. [#26](https://github.com/ATP-MiNTo/RightRoom-3D/pull/26)

### Added

- A simple brass knob on both faces of every door leaf. On a swing door it sits on the side opposite the hinge and moves when the Hinge setting changes; a double door has one on each leaf at the meeting edge, and a sliding door a handle on the leading edge of each sliding panel. [#25](https://github.com/ATP-MiNTo/RightRoom-3D/pull/25)
- An Opacity slider for windows, from 0 percent (clear, as before) to 100 percent (solid). It makes the pane more opaque, dims the daylight the window lets in, and from 50 percent also blocks the sun and moon. [#25](https://github.com/ATP-MiNTo/RightRoom-3D/pull/25)
- The phone sidebar picks the nearest preset site from the device position the first time it opens, and shows the site in use. The position itself is never stored. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- An Environment light checkbox over the 3D view. On, only the sun, moon and sky light through
  windows in exterior walls lights a room, so a room with no such window and no lamp on is dark.
  Off, the scene has a fixed baseline light. [#23](https://github.com/ATP-MiNTo/RightRoom-3D/pull/23)
- App version file (`VERSION`), this changelog, the version checks and a small version line at the
  bottom right of the app.

### Changed

- The Sun or Moon label now sits on the Mood row after a bar (`Mood [Day][Evening][Night] | Sun`), in the overlay and in the Environment Light menu, and the small "Sun controls" button left behind when the overlay is folded is gone (the menu's "Show over the 3D view" brings it back). [#26](https://github.com/ATP-MiNTo/RightRoom-3D/pull/26)
- The phone view has no overlay on the 3D view. Its sidebar now holds the Environment light, the Mood, Time and Date controls, the theme, L.Quality, the site, and at the bottom the view-only note and the app version; the Settings header closes it and the separate Close button is gone. [#26](https://github.com/ATP-MiNTo/RightRoom-3D/pull/26)
- Choosing a mood also moves the time to its preset on the site's clock (Day 08:00, Evening 18:00, Night 22:00), and the mood switch sits above the time. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- The Door, Window and Object toolbar items are hover menus like Lighting: Door and Window list their kinds and start the tool, and Object holds Box, Cylinder, L-shape, Panel, Wedge, Cabinet, Shelf, Import GLB and Library. The Opening type select is gone. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- Environment light now lives in the Lighting menu, and the sun controls can fold into an Environment Light menu beside it. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- The phone view gets a sidebar, opened by a hamburger button, with Environment light, the theme and L.Quality. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)

### Fixed

- Thin bright lines along wall edges, corners and around windows: wall pieces are merged and stitched, and wall ends overlap their neighbour by 2 mm. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- An object's sun, lamp and window-light shadow no longer starts detached from it: the shadow biases are much smaller. [#24](https://github.com/ATP-MiNTo/RightRoom-3D/pull/24)
- Windows no longer look lit from inside: glass now receives shadows.
  [#23](https://github.com/ATP-MiNTo/RightRoom-3D/pull/23)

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
