# Environment lighting

Status: Partial. PRD: [Lighting](../PRD.md#lighting). Related: [viewport-3d.md](viewport-3d.md), [derived-state-and-workers.md](derived-state-and-workers.md), [rooms.md](rooms.md). This is separate from the app's colour theme, described in [app-theme.md](app-theme.md).

## Purpose

This doc covers the light in the 3D scene: what lights the room the user sees, and what the project could store about it. Today that is one fixed rig, the same for every project, with no user control.

What is built:

- A hemisphere light (sky white, ground `#8a8378`, intensity 1.1) and one directional light (position 6, 10, 4; intensity 1.6), in `Lights`.
- ACES filmic tone mapping on the canvas, and a flat scene background that follows the app theme: `#dfe3e8` in the light theme and `#2b3139` in the dark one (`VIEWPORT_BG` in [theme.ts](../../apps/web/src/store/theme.ts)). The theme changes only this background; the lights and tone mapping are the same in both themes.
- No shadows.

What the PRD asks for that is not built:

- Placeable light sources: window sources with sun and moon following the project's location and date/time, and lamp sources (ceiling, pendant, wall, floor, table, spot, LED strip) with preset, brightness, on/off and beam angle.
- Colour-temperature presets (Warm, Day, Cool day, Moon) and a custom Kelvin slider.
- Global mood (Day, Evening, Dim/Night) driving ambient light.
- Render quality levels 1 to 5 (shadow caps, ambient occlusion, resolution scale, device check, adaptive drop).
- Cameras beyond orbit (top-down, walk mode).
- Light-aware material calibration (see the Textures section of the PRD).

## Data model

The schema has fields for lighting that nothing reads or writes at runtime:

- `LightSource {id, variantId?, kind, roomId, position, on, brightness, preset, kelvin}` in [types.ts](../../packages/schema/src/types.ts); `lightSchema` in [zod.ts](../../packages/schema/src/zod.ts) (`kind` and `preset` are free strings). `project.lights` is a Record, always `{}` in new projects ([defaults.ts](../../packages/schema/src/defaults.ts)).
- `Project.environment {mood: 'day' | 'evening' | 'night'}`, default `day`. Stored, never read.
- `Project.site {lat, lng, northDeg, dateTime}` with defaults (lat 13.7563, lng 100.5018). Stored, never read, no settings UI.
- Nothing about quality level or camera mode is stored.

The rig itself has no data: its numbers are literals in [Lights.tsx](../../apps/web/src/viewport3d/Lights.tsx).

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts), [defaults.ts](../../packages/schema/src/defaults.ts) - the unused light, site and mood fields.

Web store:

- [reconcile.ts](../../apps/web/src/store/reconcile.ts) - `removeRoom` deletes the lights of a removed room.

Web viewport:

- [Lights.tsx](../../apps/web/src/viewport3d/Lights.tsx) - `Lights`: the hemisphere and directional lights.
- [Viewport.tsx](../../apps/web/src/viewport3d/Viewport.tsx) - `Canvas` props: `toneMapping: ACESFilmicToneMapping`, `antialias`, and `Background`, which sets the clear colour from the app theme.
- [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) - surface material colours and roughness (these shape how the fixed light looks).

## Key flows

1. `Viewport` mounts `Scene`, which renders `Lights` once. There is no flow from the project to the lights: nothing subscribes to the store for light data.
2. Rendering is on demand (`frameloop="demand"`), so a light change in future must call `invalidate`.

## Rules and invariants

- Nothing in the scene may depend on `project.lights`, `environment` or `site` today. If you start using one, add the flow here and in [viewport-3d.md](viewport-3d.md).
- Light changes are project edits and go through `commit`; the render quality level is a per-device setting (PRD) and belongs in a device-level store, not the project.
- 1 unit = 1 m at the three.js boundary, so light positions are in metres.
- Removing a room must remove its lights (`removeRoom` already does).

## Tests

- None directly. [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) covers surface materials only.
- [schema.test.ts](../../packages/schema/src/schema.test.ts) parses default projects, which include the empty `lights` and `environment`.

## Known gaps and decisions

- Everything in the PRD Lighting section is unbuilt except a fixed rig and tone mapping (milestone M4).
- The schema's `kind` and `preset` on `LightSource` are free strings, and the mood values (`day`, `evening`, `night`) do not match the PRD names (Day, Evening, Dim/Night). Tighten both before the first writer exists.
- The app theme ([app-theme.md](app-theme.md)) changes the 3D background colour only. The lights and tone mapping do not follow it, so a dark theme does not dim the room. There is no lighting-specific colour theme.
- The fixed rig has no test and no control; any change is a code change.
