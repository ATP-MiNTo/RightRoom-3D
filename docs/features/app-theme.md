# App theme

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [app-shell.md](app-shell.md), [viewport-3d.md](viewport-3d.md), [environment-lighting.md](environment-lighting.md), [plan-view.md](plan-view.md).

## Purpose

The app has a light and a dark colour theme, and the user picks one in the toolbar's Theme select: Auto (follow the system), Light or Dark. Auto follows `prefers-color-scheme` live, so a change in the operating system applies without a reload. The choice is stored per device and applied before the first paint, so a reload does not flash the wrong colours.

The theme changes the toolbar, panels, dialogs, plan colours and the 3D view's background colour. It does not change the room lighting or the surface colours in the 3D scene: walls, floors, ceilings and objects look the same in both themes. The PRD does not ask for a theme. Before this feature the app already followed the system scheme through a CSS media query, with no way to override it.

## Data model

- `ThemePref` (`'light' | 'dark' | 'auto'`) and `Theme` (`'light' | 'dark'`) in [theme.ts](../../apps/web/src/app/theme.ts), with `THEME_KEY` (`rp.theme`), `DARK_QUERY` and `VIEWPORT_BG` (the 3D clear colour per theme).
- `themePref` and `theme` in `UiState` in [uiStore.ts](../../apps/web/src/store/uiStore.ts). `themePref` is the stored choice. `theme` is what it resolves to. `setThemePref` saves the choice to `localStorage` and recomputes `theme`.
- `localStorage` key `rp.theme` holds the plain string `light`, `dark` or `auto`. Any other value, a missing key or blocked storage reads as `auto`. The theme is not part of the project, its history or any export.
- CSS custom properties in [styles.css](../../apps/web/src/styles.css): light values in `:root`, dark values in `:root[data-theme='dark']`. Besides the base colours (`--bg`, `--panel`, `--ink`, `--muted`, `--line`, `--accent`, `--danger`, `--wall`) there are `--on-accent`, `--warn-bg`, `--warn-ink`, `--warn-text`, `--guide`, `--object-tint` and `--shadow`.
- The `data-theme` attribute and `color-scheme` style on `<html>` hold the resolved theme in the DOM.

## Code map

Web UI:

- [theme.ts](../../apps/web/src/app/theme.ts) - `isThemePref`, `loadThemePref`, `saveThemePref`, `resolveTheme`, `systemPrefersDark`, `applyTheme`, `VIEWPORT_BG`.
- [useThemeSync.ts](../../apps/web/src/app/useThemeSync.ts) - `useThemeSync`: re-resolves the theme when the preference changes, listens to the system query while the preference is Auto, and calls `applyTheme` whenever `theme` changes.
- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - calls `useThemeSync`.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - the Theme select (`theme-select`, in the "Appearance" group).
- [index.html](../../apps/web/index.html) - an inline script that reads `rp.theme` and the system query and sets `data-theme` and `color-scheme` before the app loads, plus `<meta name="color-scheme">`.
- [styles.css](../../apps/web/src/styles.css) - the theme variables and every colour that uses them.
- [Viewport.tsx](../../apps/web/src/viewport3d/Viewport.tsx) - `Background`: sets the canvas background from `VIEWPORT_BG`; see [viewport-3d.md](viewport-3d.md).

## Key flows

1. First paint: the inline script in `index.html` resolves the stored preference (or the system scheme for Auto or an unknown value) and sets `data-theme` and `color-scheme` on `<html>`.
2. Startup: `uiStore` is created with `themePref` from `loadThemePref` and `theme` from `resolveTheme(themePref, systemPrefersDark())`. `Shell` mounts and `useThemeSync` re-resolves and calls `applyTheme`.
3. Change: the user picks a value in the Theme select -> `setThemePref` -> `saveThemePref` and a new `themePref` and `theme` -> `useThemeSync` effects update `<html>` -> CSS variables switch -> `Background` in the 3D view gets a new colour and calls `invalidate`, because the canvas renders on demand.
4. Auto: while `themePref` is `auto`, `useThemeSync` listens to the `(prefers-color-scheme: dark)` media query and sets `theme` on each change. For Light or Dark it removes the listener.

## Rules and invariants

- `data-theme` on `<html>` is always `light` or `dark` once the app runs. The CSS has no `prefers-color-scheme` rule; the light values are the `:root` defaults and the dark ones apply only under `:root[data-theme='dark']`.
- The storage key in `index.html` and `THEME_KEY` must match (checked by [theme.test.ts](../../apps/web/src/app/theme.test.ts)).
- Every variable defined for dark must also exist in `:root`, and no variable may reference itself (also checked in `theme.test.ts`).
- New colours in the UI go through a CSS variable with a value for both themes. Do not add a hard-coded colour to a panel, the plan or a dialog.
- The theme is UI state. It never goes through `commit` and never enters history, the project or its persistence.
- The theme must not touch lights, tone mapping or surface materials in the 3D scene. Only `VIEWPORT_BG` follows the theme there.
- Storage access is wrapped in try and catch. The app must work, in Auto, when storage or `matchMedia` is unavailable.

## Tests

- [theme.test.ts](../../apps/web/src/app/theme.test.ts) - `resolveTheme`, preference storage fallbacks, `applyTheme`, `systemPrefersDark`, the viewport colours, the `index.html` key, and the stylesheet variable rules.
- [ThemeSwitch.test.tsx](../../apps/web/src/app/ThemeSwitch.test.tsx) - the Theme select sets `data-theme` and persists, Light beats a dark system, Auto follows system changes, and no `matchMedia`.
- [theme.spec.ts](../../e2e/theme.spec.ts) - Dark survives a reload without a flash, Auto follows the emulated scheme, Light stays light under a dark system, and the variables resolve to the light and dark values.

## Known gaps and decisions

- Only the 3D background follows the theme. Walls, floors, ceilings, objects and the lights are the same in both themes (a decision, see [environment-lighting.md](environment-lighting.md)).
- Hard-coded colours remain in the 3D scene on purpose: the surface colours in `LevelGeometry.tsx` and `ObjectMesh.tsx`, and the light colours in `Lights.tsx`.
- `setThemePref` computes `theme` itself and `useThemeSync` computes it again in an effect, so the value is resolved twice on a change. The result is the same.
- The inline script in `index.html` repeats the resolve logic of `theme.ts` in plain JavaScript. Keep the two in step by hand.
- The select has no hint icon and no shortcut. The theme is not exported or shared between devices.
