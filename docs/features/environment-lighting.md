# Environment lighting

Status: Partial. PRD: [Lighting](../PRD.md#lighting). Related: [viewport-3d.md](viewport-3d.md), [objects.md](objects.md), [plan-view.md](plan-view.md), [history.md](history.md), [app-shell.md](app-shell.md), [property-hints.md](property-hints.md), [rooms.md](rooms.md). This is separate from the app's colour theme, described in [app-theme.md](app-theme.md).

## Purpose

This doc covers the light in the 3D scene: the lamps the user places, the sun and moon that follow the project's place and time, the mood, and the render quality level.

What is built:

- Seven lamp kinds (ceiling, pendant, wall, floor, table, spot, LED strip) that the user adds from the toolbar, drags in the plan, and edits in the properties panel (on or off, colour preset, temperature, brightness, beam angle, yaw).
- A project-level sun and moon, drawn as directional lights from `project.site` and a date and time. Light reaches the floor through the real window holes, because walls and ceilings cast shadows and glass does not.
- A mood (Day, Evening, Night) that scales the ambient light. The mood `night` is the PRD's "Dim / Night".
- A time-of-day slider, a date input and a mood switch over the 3D pane, and a Site menu (place and north angle) in the toolbar.
- Render quality levels 1 to 5 as a per-device setting: pixel ratio, how many lights cast shadows, shadow map size and filter.
- ACES filmic tone mapping on the canvas and a flat scene background that follows the app theme (`VIEWPORT_BG` in [theme.ts](../../apps/web/src/store/theme.ts)). The theme changes only that background.

What the PRD asks for that is not built: window light sources as entities, ambient occlusion, the adaptive quality guard, the device check, top-down and walk cameras, and light-aware material calibration. See Known gaps and decisions.

Not a lamp: the sun and moon are not `LightSource` entities. They are one project-level directional light each, derived from `project.site` and never stored per window. A window passes light because the wall has a hole there, not because a window object emits it.

## Data model

Schema ([lights.ts](../../packages/schema/src/lights.ts), [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts)). The schema stays at version 1.

- `LightSource {id, variantId?, roomId?, kind, position, yaw?, on, brightness, preset, kelvin, beamAngle?}`. `kind` is one of `LIGHT_KINDS`: `ceiling | pendant | wall | floor | table | spot | strip`. `preset` is one of `LIGHT_PRESETS`: `warm | day | coolDay | moon | custom`.
- `position` is the lamp's anchor in mm (`x`, `z` are plan x and y; `y` is height). `kelvin` is an integer from `MIN_KELVIN` 1800 to `MAX_KELVIN` 10000. `brightness` is 0 to 1. `beamAngle` is 10 to 120 degrees and only spot and pendant may carry it (a missing value means `DEFAULT_BEAM_ANGLE` 45, read with `lightBeamAngle`). `yaw` is degrees in [0, 360).
- `PRESET_KELVIN`: warm 2700, day 5000, coolDay 6500, moon 4100. Choosing a named preset writes its temperature; moving the temperature slider makes the preset `custom`.
- `roomId` and `variantId` are optional: they are set from the room that holds the lamp's plan point, and deleted when the point is outside every room. A `variantId` without a `roomId` is an integrity error.
- `Project.environment {mood: 'day' | 'evening' | 'night'}`, default `day`.
- `Project.site {lat, lng, northDeg, dateTime}`. `lat` is -90 to 90, `lng` -180 to 180, `northDeg` 0 to 360, and `dateTime` an ISO 8601 UTC string (`z.iso.datetime()`). Defaults: Bangkok (13.7563, 100.5018).
- `HistoryTargetKind` includes `light` (type and zod enum).
- [integrity.ts](../../packages/schema/src/integrity.ts) reports a light with an unknown kind, an unknown room or variant, or a variant without a room.

Per-device and transient state ([uiStore.ts](../../apps/web/src/store/uiStore.ts), [dragStore.ts](../../apps/web/src/store/dragStore.ts)):

- `quality` (1 to 5, default 3), stored under `rp.quality` in `localStorage` and validated on read. Not part of the project.
- `previewDateTime`, the time slider's value while it is being dragged. `null` otherwise.
- Selection kind `light`.
- `dragStore.lightPoses` (a lamp drag preview) and `dragStore.lightLive` (a slider preview of brightness, temperature or beam angle for one lamp).

Site clock. `dateTime` stays a UTC instant. The site's local clock is UTC plus `siteOffsetHours(lng) = round(lng / 15)` whole hours. `siteClock` turns the instant into a local date and minutes, `fromSiteClock` does the reverse. Changing the site keeps the local clock reading, so the instant moves with the longitude.

## Code map

Schema:

- [lights.ts](../../packages/schema/src/lights.ts) - kinds, presets, `PRESET_KELVIN`, kelvin and beam limits, `isCeilingKind`, `hasBeamAngle`, `lightBeamAngle`.
- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts) (`lightSchema`, `siteSchema`), [integrity.ts](../../packages/schema/src/integrity.ts), [defaults.ts](../../packages/schema/src/defaults.ts).

Geometry (pure, no three.js):

- [kelvin.ts](../../packages/geometry/src/kelvin.ts) - `kelvinToLinearRgb` (a Planckian locus fit, normalised so the largest channel is 1), `tintRgb`, `MOON_TINT`.
- [sunMoon.ts](../../packages/geometry/src/sunMoon.ts) - `sunMoonDirection` (uses `suncalc`), `skyVector`, `siteOffsetHours`, `siteClock`, `fromSiteClock`, `formatClock`, `sunStrength`, `sunKelvin`, `moonStrength`.

Web, lamp logic ([lights](../../apps/web/src/lights)):

- [actions.ts](../../apps/web/src/lights/actions.ts) - `addLight`, `placeLights`, `moveLights`, `rotateLights`, `updateLight`, `setLightOn`, `setLightBrightness`, `setLightPreset`, `setLightKelvin`, `setLightBeamAngle`, `setLightYaw`, `deleteLights`, `setMood`, `setDateTime`, `setSite`. Each is one `commit`.
- [placement.ts](../../apps/web/src/lights/placement.ts) - `buildPlaceEnv` (built once per drag or add), `poseFor`, `ceilingHeightAt`, `supportHeightAt`.
- [kinds.ts](../../apps/web/src/lights/kinds.ts) - labels, `CEILING_DROP`, wall lamp and strip dimensions, `LIGHT_LIFT`, `LIGHT_HALF`, `usesYaw`, `NEW_BEAM_ANGLE`.
- [lampLight.ts](../../apps/web/src/lights/lampLight.ts) - `LAMP_LUMENS`, `CANDELA_SCALE`, `STRIP_LUMINANCE`, `lampIntensity`, `lampColour`, `isLit`.
- [rig.ts](../../apps/web/src/lights/rig.ts) - `skyRig` (ambient, sun and moon for a site, mood and time), `projectBounds`, `shadowFit`.
- [quality.ts](../../apps/web/src/lights/quality.ts) - `QUALITY_LEVELS`, `LAMP_SHADOW_MAX`. [casters.ts](../../apps/web/src/lights/casters.ts) - `chooseCasters`, `sameSet`. [cities.ts](../../apps/web/src/lights/cities.ts) - `CITIES`, `cityAt`.

Web store: [selectors.ts](../../apps/web/src/store/selectors.ts) (`useLightIds`, `useLight`), [reconcile.ts](../../apps/web/src/store/reconcile.ts) (`removeRoom` deletes the lamps of the removed room), [history.ts](../../apps/web/src/store/history.ts) and [historyFormat.ts](../../apps/web/src/store/historyFormat.ts) (see [history.md](history.md)).

Plan: [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) (`LampSymbol`), [lampDrag.ts](../../apps/web/src/plan2d/lampDrag.ts) (`beginLampDrag`), [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) (the `light` gesture). See [plan-view.md](plan-view.md).

App: [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) (Add lamp group, Lighting group with the quality select and `SiteMenu`), [LightPanel.tsx](../../apps/web/src/app/LightPanel.tsx), [SkyControls.tsx](../../apps/web/src/app/SkyControls.tsx), [fields.tsx](../../apps/web/src/app/fields.tsx) (`SliderField`, `SelectField`), [shortcuts.ts](../../apps/web/src/app/shortcuts.ts), [hints.ts](../../apps/web/src/app/hints.ts), [testHooks.ts](../../apps/web/src/app/testHooks.ts) (`lighting`).

Viewport ([viewport3d](../../apps/web/src/viewport3d)):

- [Lights.tsx](../../apps/web/src/viewport3d/Lights.tsx) - `Lights` (hemisphere ambient, sun, moon, one `LampMesh` per lamp), `useSkyRig`, `Directional`, `ShadowQuality`, `CasterSelector`. It also runs `RectAreaLightUniformsLib.init()`, once, which is why it stays in the lazy 3D chunk.
- [LampMesh.tsx](../../apps/web/src/viewport3d/LampMesh.tsx) - one lamp: the fixture and its three.js light. [lampFixtures.ts](../../apps/web/src/viewport3d/lampFixtures.ts) - fixture parts per kind.
- [lightApply.ts](../../apps/web/src/viewport3d/lightApply.ts) - plain functions that write into three.js lights (`applyDirectional`, `applyLamp`, `applyShadowType`, `disposeShadow`); the lint rules forbid mutating three objects inside hooks.
- [lightRegistry.ts](../../apps/web/src/viewport3d/lightRegistry.ts) - the live lights by role, read by the test hook. It is separate from `Lights.tsx` so the hook does not import the 3D code. [casterStore.ts](../../apps/web/src/viewport3d/casterStore.ts) - the ids of the lamps that cast shadows.
- [Viewport.tsx](../../apps/web/src/viewport3d/Viewport.tsx) - `Canvas` props: `toneMapping: ACESFilmicToneMapping`, `antialias`, `dpr` from the quality level, `shadows="percentage"`, and `Background`. [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) and [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) set `castShadow` and `receiveShadow`.

## Key flows

1. Add a lamp: a toolbar button calls `addLight(kind, x, z)` at the default placement. With no room it says "Draw a room first, then add lamps to it" and adds nothing. Otherwise `poseFor` gives the pose and one commit adds the lamp with `on` true, brightness 0.8, preset `warm` (2700 K), and a beam angle of 45 (spot) or 90 (pendant). It is then selected.
2. Placement (`poseFor`, mm, rounded to integers):
   - Ceiling, pendant, spot and strip lamps hang below the ceiling section over the point (the room's base height when none covers it): `y = ceiling height - CEILING_DROP` with ceiling 50, pendant 600, spot 30, strip 30.
   - Floor and table lamps stand on the floor, or on top of the highest object whose footprint holds the point (`supportHeightAt`).
   - A wall lamp is at height 1700 and snaps to the nearest inner wall face within 800 mm along that wall, 60 mm out from the face (half of `WALL_LAMP_DEPTH` 120), with `yaw = atan2(nx, nz)` so it faces into the room. Without a wall in reach it keeps the point and its yaw.
   - The light itself sits `LIGHT_LIFT` above the anchor: floor 1500, table 400, others 0.
3. Move: in the plan, the Select tool drags a lamp. The grabbed lamp snaps like an object (edges and alignment guides of nearby objects, then the grid; Alt turns snapping off), the others keep their offset, and each lamp is placed again at its new point. Only the drag store changes while moving; release calls `placeLights` once. Arrow keys call `moveLights`, `R` calls `rotateLights`, Delete calls `deleteLights`, Escape clears the selection or cancels a drag.
4. Edit: the properties panel calls one action per control. Sliders (temperature, brightness, beam angle, yaw) preview through `dragStore.lightLive` while dragging and commit once on release if the value changed.
5. Sky: `useSkyRig` reads `site`, `mood` and `previewDateTime ?? site.dateTime` and calls `skyRig`, which calls `sunMoonDirection`. `Directional` writes the result into the sun and moon lights with `applyDirectional` and `invalidate`.
6. Time and mood: the slider (0 to 1435 minutes in steps of 5) writes `previewDateTime` while dragging, then `setDateTime` once on release. The date input and the mood buttons commit on change. The body label shows Moon when the sun is down and the moon is up, otherwise Sun.
7. Lamp lights: `LampMesh` builds one three.js light per lamp (a `PointLight` for ceiling, wall, floor and table; a `SpotLight` for pendant and spot; a `RectAreaLight` for strip), writes intensity, colour and cone with `applyLamp`, and shows a fixture mesh that is emissive while the lamp is lit.
8. Shadow casters: `CasterSelector` ranks lit lamps by `strength / max(distance^2, 0.25^2)` to the orbit target and keeps the best `cap = QUALITY_LEVELS[quality].casters - (sun or moon active)`. Ties (within 1e-9 relative) keep the previous choice, then fall back to id order. It runs when the lamps, quality or sky casters change, and when the orbit stops. Strips are never candidates.
9. Quality: `setQuality` validates, stores `rp.quality` and updates the store; `Viewport` reads `dpr`, `ShadowQuality` calls `applyShadowType`, and lamps and sky lights resize their shadow maps.
10. Site: the Site menu sets a city from `CITIES`, or latitude, longitude and north angle by hand; `setSite` range checks, rounds latitude and longitude to 4 decimals and keeps the local clock reading.

## Rules and invariants

- Light data changes only through `commit`. The quality level is a per-device setting and is never in the project.
- Optional lamp fields (`yaw`, `beamAngle`, `roomId`, `variantId`) are deleted when absent, never set to `undefined`.
- All lamp values are mm integers at rest; 1 unit = 1 m at the three.js boundary through `toMetres`.
- Components subscribe per lamp (`useLight(id)`, `useLightIds`). No component reads the whole `lights` record, except `CasterSelector`, which needs all of them and runs only when they change.
- The scene is rendered on demand: every effect that changes a light calls `invalidate`. A slider preview moves only the drag store or `previewDateTime`, never the project.
- Sun and moon. Bearing on the plan is the compass azimuth plus `northDeg`; north up the plan is `northDeg` 0. The vector from the scene to the body is `(cos e sin b, sin e, -cos e cos b)`, world z being plan y.
  - The sun is active when its strength share is above 0: `sunStrength` is a smoothstep from 0 degrees to 15 degrees of elevation, times 1 (Day) or 0.35 (Evening). Night mood turns the sun off. Peak intensity 3.2.
  - The moon is active only when the sun is not, with intensity 0.4 times `moonStrength` (a smoothstep over 0 to 10 degrees of elevation, times 0.3 plus 0.7 of the lit fraction).
  - Sun colour goes from 2200 K at the horizon to 5600 K from 40 degrees up. Moon colour is 4100 K with `MOON_TINT` (0.3, 0.55, 1.4), re-normalised to a peak of 1.
- Ambient is a hemisphere light (sky white, ground `#8a8378`) at `HEMI_BASE` 1.1 times the mood: day 1, evening 0.25, night 0.02. It does not depend on the time of day.
- Lamp photometry. `LAMP_LUMENS` at brightness 1: ceiling 1600, pendant 500, wall 600, floor 1000, table 450, spot 250, strip 800. Intensity grows linearly with brightness. Point lights use `lumens * CANDELA_SCALE / 4pi`, with `CANDELA_SCALE` 0.057 (a calibration so a 1600 lm ceiling lamp lights the floor about as strongly as the Day ambient). Cones use `lumens * CANDELA_SCALE / (2pi (1 - cos(half angle)))`, with the beam counted as at least 20 degrees wide. The strip is a `RectAreaLight` of 1 m by 40 mm with luminance `STRIP_LUMINANCE` 50 times brightness. An off lamp or brightness 0 has intensity 0 and its light is not visible.
- The Moon lamp preset is a colour only (4100 K with the blue tint); it does not make the lamp dimmer or a moon.
- Shadows. The ceiling surfaces, walls, trim and objects cast; floors and glass do not (glass also does not receive); door swings neither cast nor receive. A ceiling is one plane facing down, so it blocks the sun from above while the room is lit from inside. Lamp shadow maps are capped at `LAMP_SHADOW_MAX` 1024 whatever the level, because a point light renders six faces. Strips never cast.
- The sun and moon shadow camera is orthographic, fitted to the project bounds: every wall node and ceiling, plus 1.5 m on each side and 500 mm above the highest ceiling (`projectBounds`, `shadowFit`). With no walls it falls back to a 6 m by 6 m box.
- Quality levels (technical spec caps):

  | Level | Pixel ratio | Shadow casters | Shadow map | Filter |
  | ----- | ----------- | -------------- | ---------- | ------ |
  | 1 | 0.5 | 1 | 512 | basic, hard-edged |
  | 2 | 0.75 | 2 | 1024 | PCF, radius 1 |
  | 3 | 1 | 4 | 2048 | PCF, radius 3 |
  | 4 | 1 | 8 | 2048 | PCF, radius 3 |
  | 5 | 1 to 2 (clamped around the device ratio) | no cap | 4096 | PCF, radius 3 |

  The sun or moon counts as the first caster. three.js 0.186 has no soft shadow map type, so "soft" is PCF with a larger radius.
- Removing a room removes its lamps in the same commit (`removeRoom`).

## Tests

- [kelvin.test.ts](../../packages/geometry/src/kelvin.test.ts), [sunMoon.test.ts](../../packages/geometry/src/sunMoon.test.ts) - colour from temperature, sun and moon positions (Bangkok at the equinox), the site clock, the strength curves. Geometry coverage is held at 90 percent or more.
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - lamp and site ranges, the beam angle rule, history target `light`, integrity checks.
- [actions.test.ts](../../apps/web/src/lights/actions.test.ts) - add, move, edit, delete, undo and redo, `removeRoom`, mood, time and site commits. [pure.test.ts](../../apps/web/src/lights/pure.test.ts) - photometry, the sky rig, bounds, caster choice, quality table, cities.
- [quality.test.ts](../../apps/web/src/store/quality.test.ts) - quality persistence and validation (with `vi.resetModules`), the time preview, lamp selection.
- [lightApply.test.ts](../../apps/web/src/viewport3d/lightApply.test.ts) - what is written into the three.js lights. [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - shadow flags of the surfaces.
- [lampDrag.test.ts](../../apps/web/src/plan2d/lampDrag.test.ts), [selectLight.test.ts](../../apps/web/src/plan2d/tools/selectLight.test.ts), [LampSymbol.test.tsx](../../apps/web/src/plan2d/LampSymbol.test.tsx) - plan drag, selection and symbol.
- [LightPanel.test.tsx](../../apps/web/src/app/LightPanel.test.tsx), [lighting.test.tsx](../../apps/web/src/app/lighting.test.tsx), [lightShortcuts.test.ts](../../apps/web/src/app/lightShortcuts.test.ts) - the panel, the time, mood, site and quality controls, and the keys.
- [lighting.spec.ts](../../e2e/lighting.spec.ts) - add a lamp in a drawn room, change its colour and power, change mood and time, reload. It reads the rendered lights through the `lighting` test hook.

## Known gaps and decisions

- Window light sources as `LightSource` entities are not built. The sun and moon are project-level (see Purpose), so a window needs no light data.
- Ambient occlusion, the adaptive quality guard (dropping a level when the frame rate falls) and the device check (choosing a start level) are not built. The quality level is only what the user picks, default 3.
- Top-down and walk cameras are not built; only the orbit camera exists.
- Light-aware material calibration is not built; surfaces keep fixed colours.
- The PRD and the technical spec disagree on the quality table. The code follows the technical spec's shadow caps (1, 2, 4, 8, all); the PRD's wording is not used.
- The Day ambient is the same at every hour; only the sun and moon change with time. Evening and Night lower the ambient and (Night) turn the sun off, whatever the clock says.
- The site clock uses whole-hour offsets of `round(lng / 15)`. Real time zones differ (Singapore, at 103.8 degrees east, shows UTC+7 where the zone is UTC+8; London in summer is not shifted). `dateTime` is always the true UTC instant.
- The shadow frustum covers the walls and ceilings plus 1.5 m. An object farther outside that box gets no sun shadow.
- A lamp's `y` is set when it is placed or moved. Changing a ceiling's height later does not move it.
- Lamps have no numeric x, y or z fields; they move by dragging or the arrow keys. They are not in the Items panel.
- Deleting a room deletes its lamps without a prompt; the warning for a room with objects ([rooms.md](rooms.md)) counts objects only.
- The app theme changes the 3D background colour only. The lights and tone mapping do not follow it.
