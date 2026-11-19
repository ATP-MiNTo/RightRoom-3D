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

- An Environment light checkbox over the 3D view. On, only the sun, moon and sky light through
  windows in exterior walls lights a room, so a room with no such window and no lamp on is dark.
  Off, the scene has a fixed baseline light. [#23](https://github.com/ATP-MiNTo/RightRoom-3D/pull/23)
- App version file (`VERSION`), this changelog, the version checks and a small version line at the
  bottom right of the app.

### Fixed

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
