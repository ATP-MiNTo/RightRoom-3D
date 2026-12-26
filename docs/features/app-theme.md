# App theme

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [app-shell.md](app-shell.md), [viewport-3d.md](viewport-3d.md), [environment-lighting.md](environment-lighting.md), [plan-view.md](plan-view.md).

## Purpose

The app has a light and a dark colour theme, and the user picks one with the toolbar's three Theme buttons, in the order Light (a sun icon), Auto (the text "Auto") and Dark (a moon icon); the pressed one is the current choice. Auto means follow the system. Auto follows `prefers-color-scheme` live, so a change in the operating system applies without a reload. The choice is stored per device, applied before the first paint (so a reload does not flash the wrong colours) and shared with other open tabs. With JavaScript off, a dark system still gets the dark colours from the stylesheet.

The theme changes the toolbar, panels, dialogs, plan colours and the 3D view's background colour. It does not change the room lighting or the surface colours in the 3D scene: walls, floors, ceilings and objects look the same in both themes. The PRD does not ask for a theme. Before this feature the app already followed the system scheme through a CSS media query, with no way to override it.

## Data model

- `ThemePref` (`'light' | 'dark' | 'auto'`) and `Theme` (`'light' | 'dark'`) in [theme.ts](../../apps/web/src/store/theme.ts), with `THEME_KEY` (`rp.theme`), `DARK_QUERY` and `VIEWPORT_BG` (the 3D clear colour per theme).
- `themePref` and `systemDark` in `UiState` in [uiStore.ts](../../apps/web/src/store/uiStore.ts). `themePref` is the stored choice and `systemDark` is the system scheme. There is no stored `theme`: it is derived with `selectTheme(s)` = `resolveTheme(s.themePref, s.systemDark)`. `setThemePref` saves the choice to `localStorage` and sets `themePref`; `setSystemDark` sets `systemDark`.
- `localStorage` key `rp.theme` holds the plain string `light`, `dark` or `auto`. Any other value, a missing key or blocked storage reads as `auto`. The theme is not part of the project, its history or any export.
- CSS custom properties in [styles.css](../../apps/web/src/styles.css): light values in `:root`; dark values in `:root[data-theme='dark']` and, repeated, in `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) { ... } }` for when no JavaScript has set `data-theme`. Besides the base colours (`--bg`, `--panel`, `--ink`, `--muted`, `--line`, `--accent`, `--danger`, `--wall`) there are `--danger-strong` (#EC5353, the same in both themes, the fill of `.danger-button`), `--on-accent`, `--warn-bg`, `--warn-ink`, `--warn-text`, `--guide`, `--object-tint` and `--shadow`, plus `--hover` (hovered buttons) and `--field-bg` (inputs and selects). The size tokens beside them do not change with the theme; see UI rules in [app-shell.md](app-shell.md).
- The `data-theme` attribute and `color-scheme` style on `<html>` hold the resolved theme in the DOM.

## Code map

Web UI:

- [theme.ts](../../apps/web/src/store/theme.ts) - the pure parts, with no DOM writes: `ThemePref`, `Theme`, `THEME_KEY`, `DARK_QUERY`, `VIEWPORT_BG`, `isThemePref`, `loadThemePref` and `saveThemePref` (both through `readLocal` and `writeLocal` in [localPrefs.ts](../../apps/web/src/persistence/localPrefs.ts)), `resolveTheme`, `systemPrefersDark`, `selectTheme`.
- [themeSync.ts](../../apps/web/src/app/themeSync.ts) - `applyTheme` and `startThemeSync()`, which returns one cleanup. It is called once from [main.tsx](../../apps/web/src/main.tsx), before `createRoot`. No component or hook is involved, so a theme change re-renders only the components that select it.
- [PhoneSidebar.tsx](../../apps/web/src/app/PhoneSidebar.tsx) - on a phone the same `ThemeSwitch` sits in the sidebar opened by the hamburger button, not in the header.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - the Theme buttons, in the "Appearance" group: a `role="group"` named "Theme" (test id `theme-select`) holding three toggle buttons with `aria-pressed` (`theme-light`, `theme-auto`, `theme-dark`; the `THEMES` list). the group is drawn as a segmented control; sun and moon come from [icons.tsx](../../apps/web/src/app/icons.tsx) with `aria-hidden`; the buttons are named "Light" and "Dark" (titles "Light theme" and "Dark theme"), and the middle one shows the text "Auto" with the name "Auto (follow system)". A click calls `setThemePref`.
- [index.html](../../apps/web/index.html) - an inline script that reads `rp.theme` and the system query (each step in its own try block) and sets `data-theme` and `color-scheme` before the app loads, plus `<meta name="color-scheme">`.
- [styles.css](../../apps/web/src/styles.css) - the theme variables and every colour that uses them.
- [Viewport.tsx](../../apps/web/src/viewport3d/Viewport.tsx) - `Background`: sets the canvas background from `VIEWPORT_BG[selectTheme(s)]`; see [viewport-3d.md](viewport-3d.md).

## Key flows

1. First paint: the inline script in `index.html` resolves the stored preference (or the system scheme for Auto or an unknown value) and sets `data-theme` and `color-scheme` on `<html>`.
2. Startup: `uiStore` is created with `themePref` from `loadThemePref` and `systemDark` from `systemPrefersDark()`. `main.tsx` calls `startThemeSync`, which refreshes `systemDark`, applies the theme once and subscribes to the store.
3. Change: the user presses a Theme button -> `setThemePref` -> `saveThemePref` and a new `themePref` -> the `startThemeSync` subscription sees `selectTheme` change and calls `applyTheme` -> CSS variables switch -> `Background` in the 3D view gets a new colour and calls `invalidate`, because the canvas renders on demand.
4. System change: `startThemeSync` always listens to the `(prefers-color-scheme: dark)` media query and calls `setSystemDark`. The resolved theme changes only under Auto, so Light and Dark ignore it.
5. Other tabs: `startThemeSync` listens to the window `storage` event. When `storageArea` is `localStorage` and the key is `rp.theme` (or null, for a clear), it sets `themePref` from `loadThemePref()`. It never writes back.

## Rules and invariants

- `data-theme` on `<html>` is always `light` or `dark` once the app runs. The light values are the `:root` defaults. The dark ones apply under `:root[data-theme='dark']`, and under `@media (prefers-color-scheme: dark)` with `:root:not([data-theme='light'])`, which only matters when JavaScript has not set `data-theme`. The two dark blocks must hold identical declarations (checked in `theme.test.ts`). `light-dark()` is not used.
- The storage key in `index.html` and `THEME_KEY` must match (checked by [theme.test.ts](../../apps/web/src/store/theme.test.ts)). The inline script is also run in the test against stubbed storage and `matchMedia`, and must agree with `resolveTheme`.
- Every variable defined for dark must also exist in `:root`, and no variable may reference itself (also checked in `theme.test.ts`).
- New colours in the UI go through a CSS variable with a value for both themes. Do not add a hard-coded colour to a panel, the plan or a dialog.
- The theme is derived from `themePref` and `systemDark` in one place (`selectTheme`); nothing else stores it.
- The theme is UI state. It never goes through `commit` and never enters history, the project or its persistence.
- The theme must not touch lights, tone mapping or surface materials in the 3D scene. Only `VIEWPORT_BG` follows the theme there.
- Storage access goes through `readLocal` and `writeLocal`, which handle blocked storage; the one direct `localStorage` use is the `storageArea` comparison in the `storage` listener, wrapped in try and catch. The app must work, in Auto, when storage or `matchMedia` is unavailable.

## Tests

- [theme.test.ts](../../apps/web/src/store/theme.test.ts) - `resolveTheme`, `selectTheme`, preference storage fallbacks, `applyTheme`, `systemPrefersDark`, the viewport colours, the `index.html` inline script run as logic (storage ok or throwing, `matchMedia` dark, light, absent or throwing, stored value light, dark, auto, invalid or missing), and the stylesheet rules (variables, and the two dark blocks being identical, read with a balanced-brace reader), and the `--danger-strong` token and `.danger-button` rule.
- [ThemeSwitch.test.tsx](../../apps/web/src/app/ThemeSwitch.test.tsx) - with `startThemeSync`: the Theme buttons set `data-theme` and persist (and the group, labels, titles, order and `aria-pressed` are checked), Light beats a dark system and ignores system changes, Auto follows them, a `storage` event changes the theme without writing back, and no `matchMedia`.
- [theme.spec.ts](../../e2e/theme.spec.ts) - Dark survives a reload; the first `data-theme` write is `dark` while `readyState` is `loading`; blocked storage on a dark system is dark at first paint; with JavaScript off a dark system gets the dark background; a change in one page reaches another page in the same context; Auto follows the emulated scheme; Light stays light under a dark system; the variables resolve to the light and dark values.

## Known gaps and decisions

- Only the 3D background follows the theme. Walls, floors, ceilings, objects and the lights are the same in both themes (a decision, see [environment-lighting.md](environment-lighting.md)).
- Hard-coded colours remain in the 3D scene on purpose: the surface colours (defaults, used when no library material is applied) in `LevelGeometry.tsx` and `ObjectMesh.tsx`, and the light colours in `Lights.tsx`.
- The inline script in `index.html` repeats the resolve logic of `theme.ts` in plain JavaScript. Keep the two in step by hand; the unit test guards the logic.
- The Theme buttons have no hint icon and no shortcut. The theme is not exported or shared between devices.
