# Environment lighting

Status: Partial. PRD: [Lighting](../PRD.md#lighting). Related: [viewport-3d.md](viewport-3d.md), [objects.md](objects.md), [plan-view.md](plan-view.md), [history.md](history.md), [app-shell.md](app-shell.md), [property-hints.md](property-hints.md), [rooms.md](rooms.md). This is separate from the app's colour theme, described in [app-theme.md](app-theme.md).

## Purpose

This doc covers the light in the 3D scene: the lamps the user places, the sun and moon that follow the project's place and time, the mood, and the render quality level.

What is built:

- Seven lamp kinds (ceiling, pendant, wall, floor, table, spot, LED strip) that the user adds from the toolbar's Lighting menu, moves by dragging in the plan or (after a double-click) in the 3D view, and edits in the properties panel: on or off, colour preset, temperature, brightness in lumens with a lux estimate, beam angle, spot tilt, rotation, strip length, X, Y and height, and a Snap to ceiling button.
- A project-level sun and moon, drawn as directional lights from `project.site` and a date and time. Light reaches the floor through the real window holes, because walls and ceilings cast shadows and glass does not.
- A mood (Day, Evening, Night) that scales the ambient light. The mood `night` is the PRD's "Dim / Night".
- A time-of-day slider, a date input and a mood switch over the 3D pane, and, in the toolbar's one Lighting menu, the Add lamp buttons, the Quality select and the site (place and north angle). On a phone (767 px and narrower) the app is view only: the 3D view with the time, date and mood overlay and the Quality select, but no lamp can be added or moved; see [app-shell.md](app-shell.md).
- Render quality levels 1 to 5 as a per-device setting: pixel ratio, how many lights cast shadows, shadow map size and filter.
- ACES filmic tone mapping on the canvas and a flat scene background that follows the app theme (`VIEWPORT_BG` in [theme.ts](../../apps/web/src/store/theme.ts)). The theme changes only that background.

What the PRD asks for that is not built: window light sources as entities, ambient occlusion, the adaptive quality guard, the device check, top-down and walk cameras, and light-aware material calibration. See Known gaps and decisions.

Not a lamp: the sun and moon are not `LightSource` entities. They are one project-level directional light each, derived from `project.site` and never stored per window. A window passes light because the wall has a hole there, not because a window object emits it.

## Data model

Schema ([lights.ts](../../packages/schema/src/lights.ts), [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts)). The schema is at version 2: version 1 stored a `brightness` from 0 to 1, and the migration in [migrate.ts](../../packages/schema/src/migrate.ts) turns it into `lumens` (see Rules and invariants).

- `LightSource {id, variantId?, roomId?, kind, position, yaw?, on, lumens, preset, kelvin, beamAngle?, tilt?, length?}`. `kind` is one of `LIGHT_KINDS`: `ceiling | pendant | wall | floor | table | spot | strip`. `preset` is one of `LIGHT_PRESETS`: `warm | day | coolDay | moon | custom`.
- `position` is the lamp's anchor in mm (`x`, `z` are plan x and y; `y` is height). `kelvin` is an integer from `MIN_KELVIN` 1800 to `MAX_KELVIN` 10000. `lumens` is the lamp's luminous output, a whole number from `MIN_LUMENS` 50 to `MAX_LUMENS` 20000 (for a strip, the total over its length). `beamAngle` is 10 to 120 degrees and only spot and pendant may carry it (a missing value means `DEFAULT_BEAM_ANGLE` 45, read with `lightBeamAngle`). `tilt` is the spot's lean from straight down, 0 to 80 degrees, spot only (missing means 0, read with `lightTilt`; a zero tilt is stored as no field). `length` is a strip's length, a whole number of mm from 100 to 10000, strip only (missing means 1000, read with `lightLength`). `yaw` is degrees in [0, 360) for every kind: it is the way a wall lamp faces, the run of a strip, the direction a spot leans towards and a plain rotation for the rest. `LAMP_LUMENS` (the default lumens of each kind) lives in the schema package.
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
- `dragStore.lightPoses` (a lamp drag preview) and `dragStore.lightLive` (a preview for one lamp: lumens, temperature or beam angle from a slider, and a strip's length while its end handle is dragged).
- `uiStore.armedLight`, the lamp armed for moving in the 3D view by a double-click. Any other selection or a tool change disarms it.

Site clock. `dateTime` stays a UTC instant. The site's local clock is UTC plus `siteOffsetHours(lng) = round(lng / 15)` whole hours. `siteClock` turns the instant into a local date and minutes, `fromSiteClock` does the reverse. Changing the site keeps the local clock reading, so the instant moves with the longitude.

## Code map

Schema:

- [lights.ts](../../packages/schema/src/lights.ts) - kinds, presets, `PRESET_KELVIN`, kelvin, beam, lumen, tilt and strip length limits, `LAMP_LUMENS`, `isCeilingKind`, `hasBeamAngle`, `hasTilt`, `lightBeamAngle`, `lightTilt`, `lightLength`.
- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts) (`lightSchema`, `siteSchema`), [integrity.ts](../../packages/schema/src/integrity.ts), [defaults.ts](../../packages/schema/src/defaults.ts).

Geometry (pure, no three.js):

- [kelvin.ts](../../packages/geometry/src/kelvin.ts) - `kelvinToLinearRgb` (a Planckian locus fit, normalised so the largest channel is 1), `tintRgb`, `MOON_TINT`.
- [photometry.ts](../../packages/geometry/src/photometry.ts) - `intensityCd` (candela of a point lamp or cone) and `illuminanceBelow` (lux straight below a lamp).
- [ceilingPlane.ts](../../packages/geometry/src/ceilingPlane.ts) - `planeHeightAt`, the height of a sloped ceiling section's plane at a plan point.
- [sunMoon.ts](../../packages/geometry/src/sunMoon.ts) - `sunMoonDirection` (uses `suncalc`), `skyVector`, `siteOffsetHours`, `siteClock`, `fromSiteClock`, `formatClock`, `sunStrength`, `sunKelvin`, `moonStrength`.

Web, lamp logic ([lights](../../apps/web/src/lights)):

- [actions.ts](../../apps/web/src/lights/actions.ts) - `addLight`, `placeLights` (poses plus optional extra fields in one commit), `moveLights`, `rotateLights` (every kind), `setLightPosition` (typed X, Y or height), `snapLightToCeiling`, `updateLight`, `setLightOn`, `setLightLumens`, `setLightPreset`, `setLightKelvin`, `setLightBeamAngle`, `setLightTilt`, `setLightLength`, `setLightYaw`, `deleteLights`, `setMood`, `setDateTime`, `setSite`. Each is one `commit`.
- [placement.ts](../../apps/web/src/lights/placement.ts) - `buildPlaceEnv` (built once per drag or add), `poseFor` (with an optional typed height), `ceilingHeightAt` (flat and sloped sections), `ceilingSnapHeight`, `supportHeightAt`.
- [kinds.ts](../../apps/web/src/lights/kinds.ts) - labels, `CEILING_DROP`, `SNAP_CEILING_DROP`, wall lamp and strip dimensions, `LIGHT_LIFT`, `LIGHT_HALF` and `lightHalf` (a strip follows its length), `NEW_BEAM_ANGLE`.
- [lampLight.ts](../../apps/web/src/lights/lampLight.ts) - `CANDELA_SCALE`, `STRIP_LUMINANCE_PER_LM_M`, `lampIntensity`, `lampLuxBelow`, `lampGlow`, the log brightness slider (`lumensFromSlider`, `sliderFromLumens`, `niceLumens`), `lampColour`, `isLit`.
- [rig.ts](../../apps/web/src/lights/rig.ts) - `skyRig` (ambient, sun and moon for a site, mood and time), `projectBounds`, `shadowFit`.
- [quality.ts](../../apps/web/src/lights/quality.ts) - `QUALITY_LEVELS`, `LAMP_SHADOW_MAX`. [casters.ts](../../apps/web/src/lights/casters.ts) - `chooseCasters`, `sameSet`. [cities.ts](../../apps/web/src/lights/cities.ts) - `CITIES`, `cityAt`.

Web store: [selectors.ts](../../apps/web/src/store/selectors.ts) (`useLightIds`, `useLight`), [reconcile.ts](../../apps/web/src/store/reconcile.ts) (`removeRoom` deletes the lamps of the removed room), [history.ts](../../apps/web/src/store/history.ts) and [historyFormat.ts](../../apps/web/src/store/historyFormat.ts) (see [history.md](history.md)).

Plan: [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) (`LampSymbol`: orientation tick, spot aim arrow, strip end handles), [lampDrag.ts](../../apps/web/src/plan2d/lampDrag.ts) (`beginLampDrag`, `beginStripEndDrag`), [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) (the `light` and `stripEnd` gestures). See [plan-view.md](plan-view.md).

App: [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) (the Lighting button) and [LightingMenu.tsx](../../apps/web/src/app/LightingMenu.tsx) (`LightingMenu`: Add lamp section, `QualitySelect`, site fields), [LightPanel.tsx](../../apps/web/src/app/LightPanel.tsx) (fields, lux estimate, Snap to ceiling), [SkyControls.tsx](../../apps/web/src/app/SkyControls.tsx), [fields.tsx](../../apps/web/src/app/fields.tsx) (`SliderField`, `SelectField`), [shortcuts.ts](../../apps/web/src/app/shortcuts.ts), [hints.ts](../../apps/web/src/app/hints.ts), [testHooks.ts](../../apps/web/src/app/testHooks.ts) (`lighting`).

Viewport ([viewport3d](../../apps/web/src/viewport3d)):

- [Lights.tsx](../../apps/web/src/viewport3d/Lights.tsx) - `Lights` (hemisphere ambient, sun, moon, one `LampMesh` per lamp), `useSkyRig`, `Directional`, `ShadowQuality`, `CasterSelector`, `ProbeBridge` (hands the live render state to the test hook). It also runs `RectAreaLightUniformsLib.init()`, once, which is why it stays in the lazy 3D chunk.
- [LampMesh.tsx](../../apps/web/src/viewport3d/LampMesh.tsx) - one lamp: the fixture, an invisible pick sphere, its three.js light, the spot's aim and, while a spot or pendant is selected, a wire beam cone (`BeamCone`). [lampFixtures.ts](../../apps/web/src/viewport3d/lampFixtures.ts) - fixture parts per kind.
- [MoveLamp3d.tsx](../../apps/web/src/viewport3d/MoveLamp3d.tsx) - moving a lamp in the 3D view (see Key flows). `lampGroups` in [lightRegistry.ts](../../apps/web/src/viewport3d/lightRegistry.ts) holds the rendered group of each lamp for picking.
- [lightApply.ts](../../apps/web/src/viewport3d/lightApply.ts) - plain functions that write into three.js lights (`makeLampLight`, `applyDirectional`, `applyLamp`, `aimSpot`, `writeCone`, `applyShadowType`, `disposeShadow`); the lint rules forbid mutating three objects inside hooks.
- [lightRegistry.ts](../../apps/web/src/viewport3d/lightRegistry.ts) - the live lights by role, read by the test hook. It is separate from `Lights.tsx` so the hook does not import the 3D code. [casterStore.ts](../../apps/web/src/viewport3d/casterStore.ts) - the ids of the lamps that cast shadows.
- [Viewport.tsx](../../apps/web/src/viewport3d/Viewport.tsx) - `Canvas` props: `toneMapping: ACESFilmicToneMapping`, `antialias`, `dpr` from the quality level, `shadows="percentage"`, and `Background`. [LevelGeometry.tsx](../../apps/web/src/viewport3d/LevelGeometry.tsx) and [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) set `castShadow` and `receiveShadow`.

## Key flows

1. Add a lamp: a button in the Lighting menu (hover, focus or click opens it; it closes after the add) calls `addLight(kind, x, z)` at the default placement. With no room it says "Draw a room first, then add lamps to it" and adds nothing. Otherwise `poseFor` gives the pose and one commit adds the lamp with `on` true, the kind's default `lumens` (`LAMP_LUMENS`: ceiling 1600, pendant 800, wall 600, floor 1000, table 450, spot 500, strip 800), preset `warm` (2700 K), and a beam angle of 45 (spot) or 90 (pendant). It is then selected.
2. Placement (`poseFor`, mm, rounded to integers):
   - Ceiling, pendant, spot and strip lamps hang below the ceiling section over the point (the room's base height when none covers it): `y = ceiling height - CEILING_DROP` with ceiling 50, pendant 600, spot 30, strip 30.
   - Floor and table lamps stand on the floor, or on top of the highest object whose footprint holds the point (`supportHeightAt`).
   - A wall lamp is at height 1700 and snaps to the nearest inner wall face within 800 mm along that wall, 60 mm out from the face (half of `WALL_LAMP_DEPTH` 120), with `yaw = atan2(nx, nz)` so it faces into the room. Without a wall in reach it keeps the point and its yaw.
   - The light itself sits `LIGHT_LIFT` above the anchor: floor 1500, table 400, others 0.
   - Every kind keeps its `yaw` (a zero yaw of a kind that does not need one is stored as no field). A typed height (`poseFor`'s `height`) replaces the height the kind would take and is held between the floor and the ceiling over the lamp, less the lift of a floor or table lamp.
   - The ceiling over a point is `ceilingHeightAt`: a flat section's height, or for a sloped (`plane`) section the plane through its three points evaluated at the point (`planeHeightAt`, x and plan y with the height in `y`; a vertical plane has no height and is skipped). Where sections overlap the lowest counts. With no section there it falls back to the room's base height.
3. Move: in the plan, the Select tool drags a lamp. The grabbed lamp snaps like an object (edges and alignment guides of nearby objects, then the grid; Alt turns snapping off), the others keep their offset, and each lamp is placed again at its new point. Only the drag store changes while moving; release calls `placeLights` once. Arrow keys call `moveLights`, `R` calls `rotateLights`, Delete calls `deleteLights`, Escape clears the selection or cancels a drag.
4. Edit: the properties panel calls one action per control. Sliders (temperature, brightness, beam angle) preview through `dragStore.lightLive` while dragging and commit once on release if the value changed. The panel has:
   - Brightness (lm): a logarithmic slider (50 to 20000 lm over 1000 steps, rounded to figures a person would pick) and an exact Lumens field, with a read-only line "About N lux at the floor below it" (`lampLuxBelow`) and a hint that a 40 W bulb is about 450 lm, a 60 W bulb 800 lm and a 100 W bulb 1600 lm.
   - Beam angle (spot, pendant), Tilt (spot, 0 to 80 degrees from straight down) and a rotation field for every kind, labelled Direction for a spot (the way the tilt leans) and Rotation for the others.
   - Length (strip only, 100 mm to 10 m). Changing it keeps the lumens per metre, so the lumens scale with the length in the same commit.
   - X, Y (plan) and Height as length fields. X and Y place the lamp again like a drag (height from the ceiling or the floor, wall snap); Height sets the height outright. All go through `setLightPosition` and `placeLights`.
   - Snap to ceiling (every kind but the wall lamp): `snapLightToCeiling` sets the height to the ceiling over the lamp minus `SNAP_CEILING_DROP` (ceiling 50, pendant 600, spot 30, strip 30; floor 1650 and table 500, which lift the lamp so its light and the top of its shade sit just under the ceiling), one commit labelled "Snap lamp to ceiling". A wall lamp says it has no ceiling to snap to.
   - R and Shift+R turn the selected lamps by the rotation step, for every kind.
   - In the plan a selected strip shows a handle at each end. Dragging one (`beginStripEndDrag`) keeps the far end fixed, rounds the length to 10 mm (Alt: 1 mm), previews through the drag store and commits once with the new length, position and lumens.
   - Moving in the 3D view: a double-click on a lamp in Select mode (`MoveLamp3d`) arms it (`armLight`), unless an object is in front of it. A press and drag on the armed lamp then slides it over the horizontal plane through the grabbed point; Shift at the press switches to height (`elevationFromRay`). The motion is the plan's `beginLampDrag`, so wall, ceiling and floor snapping, the drag-store preview and the one commit on release are the same. Escape abandons a drag, and a second Escape disarms. The fixtures take part in picking, and each lamp has an invisible 0.4 m pick sphere (a strip's is as long as the strip).
5. Sky: `useSkyRig` reads `site`, `mood` and `previewDateTime ?? site.dateTime` and calls `skyRig`, which calls `sunMoonDirection`. `Directional` writes the result into the sun and moon lights with `applyDirectional` and `invalidate`.
6. Time and mood: the slider (0 to 1435 minutes in steps of 5) writes `previewDateTime` while dragging, then `setDateTime` once on release. The date input and the mood buttons commit on change. The body label shows Moon when the sun is down and the moon is up, otherwise Sun.
7. Lamp lights: `LampMesh` builds one three.js light per lamp with `makeLampLight` (a `PointLight` for ceiling, wall, floor and table; a `SpotLight` for pendant and spot; a `RectAreaLight` for strip), writes intensity, colour and cone with `applyLamp` (a strip's width is its length in metres, resized in place, nothing is rebuilt), points a spot with `aimSpot` and shows a fixture mesh that is emissive while the lamp is lit (its glow follows the log of the lumens, `lampGlow`). Every light sits at its lamp's origin. A spot's target is a child of the lift group, at `(0, -cos tilt, sin tilt)` in the lamp's own space, so the lamp's yaw turns the lean towards the plan. While a spot or pendant is selected a wire cone (`BeamCone`: 24 rim segments and 4 spokes, 1.2 m along the aim) shows its beam; its vertices are rewritten in place when the beam or tilt changes.
8. Shadow casters: `CasterSelector` ranks lit lamps by `strength / max(distance^2, 0.25^2)` to the orbit target and keeps the best `cap = QUALITY_LEVELS[quality].casters - (sun or moon active)`. Ties (within 1e-9 relative) keep the previous choice, then fall back to id order. It runs when the lamps, quality or sky casters change, and when the orbit stops. Strips are never candidates.
9. Quality: `setQuality` validates, stores `rp.quality` and updates the store; `Viewport` reads `dpr`, `ShadowQuality` calls `applyShadowType`, and lamps and sky lights resize their shadow maps.
10. Site: the Site section of the Lighting menu sets a city from `CITIES`, or latitude, longitude and north angle by hand; `setSite` range checks, rounds latitude and longitude to 4 decimals and keeps the local clock reading.

## Rules and invariants

- Light data changes only through `commit`. The quality level is a per-device setting and is never in the project.
- Optional lamp fields (`yaw`, `beamAngle`, `tilt`, `length`, `roomId`, `variantId`) are deleted when absent, never set to `undefined`.
- Schema 1 to 2 (`migrations[1]`): each lamp's `brightness` (0 to 1, a share of its kind's output) becomes `lumens = round(brightness * kindLumens)` kept within 50 to 20000, with the old per-kind outputs (ceiling 1600, pendant 500, wall 600, floor 1000, table 450, spot 250, strip 800) fixed inside the migration so it does not move when the defaults do, and `brightness` is deleted. A missing or non-numeric brightness counts as 0.8 and an unknown kind uses the ceiling's output. A new lamp's default lumens differ from what the old default brightness 0.8 gave (pendant 800 now, 400 then; spot 500 now, 200 then).
- The three.js light of every lamp sits at the lamp's origin. A `SpotLight` starts at `Object3D.DEFAULT_UP` (0, 1, 0), so `makeLampLight` resets it; left alone, the light of a spot or pendant sits a metre above its anchor, which is above the ceiling for the default heights, and the ceiling's shadow then blocks the whole beam.
- All lamp values are mm integers at rest; 1 unit = 1 m at the three.js boundary through `toMetres`.
- Components subscribe per lamp (`useLight(id)`, `useLightIds`). No component reads the whole `lights` record, except `CasterSelector`, which needs all of them and runs only when they change.
- The scene is rendered on demand: every effect that changes a light calls `invalidate`. A slider preview moves only the drag store or `previewDateTime`, never the project.
- Sun and moon. Bearing on the plan is the compass azimuth plus `northDeg`; north up the plan is `northDeg` 0. The vector from the scene to the body is `(cos e sin b, sin e, -cos e cos b)`, world z being plan y.
  - The sun is active when its strength share is above 0: `sunStrength` is a smoothstep from 0 degrees to 15 degrees of elevation, times 1 (Day) or 0.35 (Evening). Night mood turns the sun off. Peak intensity 3.2.
  - The moon is active only when the sun is not, with intensity 0.4 times `moonStrength` (a smoothstep over 0 to 10 degrees of elevation, times 0.3 plus 0.7 of the lit fraction).
  - Sun colour goes from 2200 K at the horizon to 5600 K from 40 degrees up. Moon colour is 4100 K with `MOON_TINT` (0.3, 0.55, 1.4), re-normalised to a peak of 1.
- Ambient is a hemisphere light (sky white, ground `#8a8378`) at `HEMI_BASE` 1.1 times the mood: day 1, evening 0.25, night 0.02. It does not depend on the time of day.
- Lamp photometry. A lamp's output is `lumens`, a real unit, not a share: default 1600 lm for a ceiling lamp, 800 pendant, 600 wall, 1000 floor, 450 table, 500 spot, 800 strip; the range is 50 to 20000.
  - Physical side (`photometry.ts`): a point lamp has I = lumens / 4pi candela; a cone (spot, pendant) has I = lumens / (2pi (1 - cos(half angle))), with the beam counted as at least 20 degrees wide; illuminance straight below at height h is E = I / h^2 lux. A strip is an area source: E = lumens / ((L + 2h) 2h) for length L. The panel's "about N lux at the floor" is this estimate with h the light's height above the floor (the anchor plus the lift of a floor or table lamp), ignoring walls and ambient. For example 1600 lm at 2.65 m is about 18 lux.
  - Scene side (`lampLight.ts`): the renderer is given candela times `CANDELA_SCALE` 0.15 (scene units per lux), so a point lamp is `lumens * 0.15 / 4pi` and a cone `lumens * 0.15 / (2pi (1 - cos half))`. The scene is not photometric: its ambient is a hemisphere light of 1.1 (Day), 0.275 (Evening) and 0.022 (Night) scene units, which stand for daylight and are deliberately weak next to a lamp, so a lamp matters at every mood. The floor then reads `E_lux * 0.15` scene units: a default 1600 lm ceiling lamp gives about 2.7 under itself at 2.65 m (2.5 times Day, about 10 times Evening and over 120 times Night); a default 500 lm spot at 2.6 m about 23 and a default 800 lm pendant at 2.1 m about 15, which saturate the tone mapping to a pale pool. These ratios are tested in `pure.test.ts` (the calibration block) and the end-to-end specs read the rendered floor from above.
  - A strip is a `RectAreaLight` 40 mm wide whose width is its length. A flat emitter of area A seen from below has I = L A, and a Lambertian one that puts out F lumens has I = F / pi, so its luminance is L = F / (pi A) times `CANDELA_SCALE`: `STRIP_LUMINANCE_PER_LM_M` = 0.15 / (pi * 0.04) = about 1.19 scene units per lumen per metre of length (the default strip gets about 955). It follows lumens per metre, so lengthening a strip at constant lumens per metre keeps its luminance; lengthening the strip in the panel scales the lumens with it.
  - An off lamp has intensity 0 and its light is not visible. A lamp that is on always gives light (the minimum is 50 lm).
  - Before this calibration the scale was 0.057 and the lamps were hard to see against the Day ambient.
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
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - lamp and site ranges (lumens, tilt, length), the beam angle rule, history target `light`, integrity checks, and the migration from schema 1 (brightness to lumens).
- [photometry.test.ts](../../packages/geometry/src/photometry.test.ts) - candela, lux below a lamp and the plane height of a sloped ceiling (`planeHeightAt`).
- [actions.test.ts](../../apps/web/src/lights/actions.test.ts) - add (default lumens), move, typed position, rotate every kind, snap to ceiling, sloped ceilings, strip length, spot tilt, edit, delete, undo and redo, `removeRoom`, mood, time and site commits. [pure.test.ts](../../apps/web/src/lights/pure.test.ts) - photometry, the calibration against the ambient, the lux estimate, the log slider, the sky rig, bounds, caster choice, quality table, cities.
- [quality.test.ts](../../apps/web/src/store/quality.test.ts) - quality persistence and validation (with `vi.resetModules`), the time preview, lamp selection.
- [lightApply.test.ts](../../apps/web/src/viewport3d/lightApply.test.ts) - what is written into the three.js lights: light types and origins (the spot at the origin), the spot aim, the beam cone, a strip's width. [LevelGeometry.test.ts](../../apps/web/src/viewport3d/LevelGeometry.test.ts) - shadow flags of the surfaces.
- [lampDrag.test.ts](../../apps/web/src/plan2d/lampDrag.test.ts) (also the height drag and the strip end drag), [selectLight.test.ts](../../apps/web/src/plan2d/tools/selectLight.test.ts), [LampSymbol.test.tsx](../../apps/web/src/plan2d/LampSymbol.test.tsx) - plan drag, selection and symbol.
- [LightPanel.test.tsx](../../apps/web/src/app/LightPanel.test.tsx), [lighting.test.tsx](../../apps/web/src/app/lighting.test.tsx), [lightShortcuts.test.ts](../../apps/web/src/app/lightShortcuts.test.ts) - the panel, the Lighting menu (it holds Add lamp, Quality and the site fields, closes after an add, and the bar shows none of them until it is opened), the time, mood, site and quality controls, and the keys.
- [lighting.spec.ts](../../e2e/lighting.spec.ts) - add a lamp (through `clickAddLamp` in [helpers.ts](../../e2e/helpers.ts), which hovers the Lighting button first) in a drawn room, change its colour and power, change mood and time, reload. It reads the rendered lights through the `lighting` test hook (type, visibility, intensity, colour, world position, a spot's aim point, a strip's width) and the rendered floor through `topDownProbe`, which draws the scene once from straight above (ceilings are one-sided, so they do not hide the floor) and reads the pixels. Checks: every kind sits where it is stored and lights the floor near it at Night; a default ceiling lamp lifts the floor at Evening and Night and beats Day ambient; a spot and a pendant light the floor beneath them (the regression for the pendant that gave no light); a spot's tilt and direction move its pool; strip length from the panel and the end handle; Snap to ceiling; double-click, drag and Shift-drag of a lamp in 3D; R and lumens through a reload.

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
- Lamps are not in the Items panel (its rows, groups, tree keyboard model and windowing are object-only; lamps would need their own row kind). They are listed only by selecting them in the plan or 3D.
- A typed X or Y places the lamp again like a drag, so a custom height is replaced by the height of the ceiling or floor at the new point; only the Height field and a Shift drag in 3D set a height that holds until the next move. There is no flag that remembers a lamp is "hung" or "lowered".
- A strip's lumens are for its current length. Changing the length keeps lumens per metre, so a longer strip is brighter overall; to change the lumens alone, edit Brightness afterwards.
- The armed-lamp state has no on-screen hint like the armed object's "Drag to move" banner.
- A height, typed or dragged, is held under the ceiling over the lamp; a floor or table lamp stops its lift lower. Sloped ceiling sections have no UI to create them yet, so the plane evaluation is covered by tests only.
- The calibration is by eye and by the tests' ratios, not by a light meter: a spot or pendant at the default lumens saturates the pool to a pale disc under the ACES tone mapping.
- Deleting a room deletes its lamps without a prompt; the warning for a room with objects ([rooms.md](rooms.md)) counts objects only.
- The app theme changes the 3D background colour only. The lights and tone mapping do not follow it.
