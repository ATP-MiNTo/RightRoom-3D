import type { ReactNode } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type LengthMode, type Quality, type Tool } from '../store/uiStore';
import { ImportGlb } from '../objects/ImportGlb';
import { addPreset } from '../objects/actions';
import { CITIES, cityAt } from '../lights/cities';
import { LIGHT_KIND_LIST } from '../lights/kinds';
import { addLight, setSite } from '../lights/actions';
import { defaultPlacement } from '../objects/defaultPlacement';
import { PRESET_LABELS, type PresetId } from '../objects/presets';
import type { LightKind, OpeningKind } from '@rp/schema';
import type { HelperSettings } from '@rp/geometry';
import { LengthField, NumberField } from './fields';
import { MODES, MODE_NAMES, type LayoutMode } from './layout';
import { useLayoutStore } from './layoutStore';
import { escapeKey } from './shortcuts';
import { canUndoAt } from '../store/history';
import { OPENING_KINDS } from '../store/openingKinds';
import { HoverMenu } from './HoverMenu';
import { HistoryMenu } from './HistoryMenu';
import type { ThemePref } from '../store/theme';
import type { HintKey } from './hints';
import { CheckWithHint, FieldLabel, hintIdFor, InfoHint } from './InfoHint';

const TOOLS: { tool: Tool; label: string; key: string }[] = [
  { tool: 'select', label: 'Select', key: 'V' },
  { tool: 'wall', label: 'Wall', key: 'W' },
  { tool: 'opening', label: 'Door/window', key: 'D' },
  { tool: 'column', label: 'Column', key: 'C' },
  { tool: 'beam', label: 'Beam', key: 'B' },
  { tool: 'ceiling', label: 'Ceiling', key: 'S' },
  { tool: 'measure', label: 'Measure', key: 'M' },
];

const HELPERS: {
  key: Exclude<keyof HelperSettings, 'gridStep'>;
  label: string;
  hint: HintKey;
}[] = [
  { key: 'surfaceSnap', label: 'Surface snap', hint: 'helper-surface-snap' },
  { key: 'edgeSnap', label: 'Edge snap', hint: 'helper-edge-snap' },
  { key: 'alignGuides', label: 'Alignment guides', hint: 'helper-align-guides' },
  { key: 'gridSnap', label: 'Grid snap', hint: 'helper-grid-snap' },
  { key: 'clearance', label: 'Clearance zones', hint: 'helper-clearance' },
  { key: 'collision', label: 'Collision warning', hint: 'helper-collision' },
];

const SUN = (
  <svg
    viewBox="0 0 16 16"
    width="16"
    height="16"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
  >
    <circle cx="8" cy="8" r="3" strokeWidth="1.5" />
    <path
      d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

const MOON = (
  <svg
    viewBox="0 0 16 16"
    width="16"
    height="16"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
  >
    <path
      d="M13 9.6A5.5 5.5 0 0 1 6.4 3a5.5 5.5 0 1 0 6.6 6.6Z"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

const THEMES: { pref: ThemePref; title: string; label: string; icon?: ReactNode }[] = [
  { pref: 'light', title: 'Light theme', label: 'Light', icon: SUN },
  { pref: 'auto', title: 'Follow the system theme', label: 'Auto (follow system)' },
  { pref: 'dark', title: 'Dark theme', label: 'Dark', icon: MOON },
];

const QUALITY_NAMES: Record<Quality, string> = {
  1: '1 (fastest)',
  2: '2',
  3: '3',
  4: '4',
  5: '5 (best)',
};

const PRESETS: PresetId[] = ['box', 'cylinder', 'lshape', 'panel', 'wedge', 'cabinet', 'shelf'];

export function Toolbar({
  onProjects,
  onLibrary,
  onMaterials,
}: {
  onProjects: () => void;
  onLibrary: () => void;
  onMaterials: () => void;
}) {
  const tool = useUiStore((s) => s.tool);
  const openingKind = useUiStore((s) => s.openingKind);
  const ceilingHeight = useUiStore((s) => s.ceilingHeight);
  const planGrid = useUiStore((s) => s.planGrid);
  const lengthMode = useUiStore((s) => s.lengthMode);
  const helpers = useUiStore((s) => s.helpers);
  const helpersOn = HELPERS.filter((h) => helpers[h.key]).length;
  const rotationStep = useUiStore((s) => s.rotationStep);
  const themePref = useUiStore((s) => s.themePref);
  const canUndo = useProjectStore((s) => canUndoAt(s.history));
  const canRedo = useProjectStore((s) => s.history.cursor < s.history.lastSeq);
  const name = useProjectStore((s) => s.project.name);
  const layoutMode = useLayoutStore((s) => s.mode);
  const quality = useUiStore((s) => s.quality);
  const addLamp = (kind: LightKind) => {
    const at = defaultPlacement();
    const id = addLight(kind, at.x, at.z);
    if (id) useUiStore.getState().select('light', [id]);
  };
  const addObject = (preset: PresetId) => {
    const at = defaultPlacement();
    const id = addPreset(preset, at.x, at.z);
    if (id) useUiStore.getState().select('object', [id]);
  };

  return (
    <header className="toolbar" role="toolbar" aria-label="Tools">
      <div className="group" role="group" aria-label="Project">
        <button type="button" data-testid="open-projects" onClick={onProjects} title="Projects">
          {name}
        </button>
        <button
          type="button"
          data-testid="undo"
          disabled={!canUndo}
          onClick={() => useProjectStore.getState().undo()}
          title="Undo (Ctrl+Z)"
        >
          Undo
        </button>
        <HistoryMenu />
        <button
          type="button"
          data-testid="redo"
          disabled={!canRedo}
          onClick={() => useProjectStore.getState().redo()}
          title="Redo (Ctrl+Shift+Z)"
        >
          Redo
        </button>
      </div>
      <div className="group" role="group" aria-label="Drawing tools">
        {TOOLS.map(({ tool: t, label, key }) => (
          <button
            type="button"
            key={t}
            data-testid={`tool-${t}`}
            aria-pressed={tool === t}
            className={tool === t ? 'active' : ''}
            title={`${label} (${key})`}
            onClick={() => useUiStore.getState().setTool(t)}
          >
            {label}
          </button>
        ))}
      </div>
      {tool === 'opening' && (
        <>
          <select
            aria-label="Opening type"
            aria-describedby={hintIdFor('opening-type')}
            data-testid="opening-type"
            value={openingKind}
            onChange={(e) => useUiStore.getState().setOpeningKind(e.target.value as OpeningKind)}
          >
            {OPENING_KINDS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <InfoHint
            hint="opening-tool-type"
            label="opening type"
            popId={hintIdFor('opening-type')}
          />
        </>
      )}
      {tool === 'ceiling' && (
        <LengthField
          label="Section height"
          hint="ceiling-new-height"
          value={ceilingHeight}
          testId="ceiling-tool-height"
          onCommit={(mm) => useUiStore.getState().setCeilingHeight(mm)}
        />
      )}
      <div className="group" role="group" aria-label="Grid">
        <FieldLabel htmlFor="grid-step" hint="grid">
          Grid
        </FieldLabel>
        <select
          id="grid-step"
          aria-describedby={hintIdFor('grid-step')}
          data-testid="grid-step"
          value={planGrid}
          onChange={(e) =>
            useUiStore.getState().setPlanGrid(Number(e.target.value) as typeof planGrid)
          }
        >
          <option value={10}>1 cm</option>
          <option value={50}>5 cm</option>
          <option value={100}>10 cm</option>
          <option value={0}>Off</option>
        </select>
      </div>
      <div className="group" role="group" aria-label="Length mode">
        <FieldLabel htmlFor="length-mode" hint="length-mode">
          Lengths
        </FieldLabel>
        <select
          id="length-mode"
          aria-describedby={hintIdFor('length-mode')}
          data-testid="length-mode"
          value={lengthMode}
          onChange={(e) => useUiStore.getState().setLengthMode(e.target.value as LengthMode)}
        >
          <option value="inner">Room face</option>
          <option value="centre">Centre line</option>
        </select>
      </div>
      <div className="group" role="group" aria-label="Add object">
        {PRESETS.map((p) => (
          <button type="button" key={p} data-testid={`add-${p}`} onClick={() => addObject(p)}>
            {PRESET_LABELS[p]}
          </button>
        ))}
        <ImportGlb />
        <button type="button" data-testid="open-library" onClick={onLibrary}>
          Library
        </button>
        <button type="button" data-testid="open-materials" onClick={onMaterials}>
          Materials
        </button>
      </div>
      <div className="group" role="group" aria-label="Add lamp">
        {LIGHT_KIND_LIST.map(([kind, label]) => (
          <button
            type="button"
            key={kind}
            data-testid={`add-lamp-${kind}`}
            title={`Add ${label.toLowerCase()}`}
            onClick={() => addLamp(kind)}
          >
            {label.replace(/ lamp$/, '')}
          </button>
        ))}
      </div>
      <div className="group" role="group" aria-label="Lighting">
        <FieldLabel htmlFor="quality" hint="quality">
          Quality
        </FieldLabel>
        <select
          id="quality"
          aria-describedby={hintIdFor('quality')}
          data-testid="quality"
          value={quality}
          onChange={(e) => useUiStore.getState().setQuality(Number(e.target.value) as Quality)}
        >
          {([1, 2, 3, 4, 5] as const).map((q) => (
            <option key={q} value={q}>
              {QUALITY_NAMES[q]}
            </option>
          ))}
        </select>
        <SiteMenu />
      </div>
      <div className="group helpers" role="group" aria-label="Placement helpers">
        <HoverMenu label={`Snap (${helpersOn}/${HELPERS.length})`} panelLabel="Snap options">
          {HELPERS.map(({ key, label, hint }) => (
            <CheckWithHint
              key={key}
              hint={hint}
              label={label.toLowerCase()}
              controlId={`helper-${key}`}
            >
              <label className="check">
                <input
                  type="checkbox"
                  id={`helper-${key}`}
                  aria-describedby={hintIdFor(`helper-${key}`)}
                  data-testid={`helper-${key}`}
                  checked={helpers[key]}
                  onChange={(e) => useUiStore.getState().setHelper(key, e.target.checked)}
                />
                {label}
              </label>
            </CheckWithHint>
          ))}
          <div className="check-with-hint">
            <select
              aria-label="Grid snap step"
              aria-describedby={hintIdFor('helper-grid-step')}
              data-testid="helper-gridStep"
              value={helpers.gridStep}
              onChange={(e) =>
                useUiStore
                  .getState()
                  .setHelper('gridStep', Number(e.target.value) as HelperSettings['gridStep'])
              }
            >
              <option value={10}>1 cm</option>
              <option value={50}>5 cm</option>
              <option value={100}>10 cm</option>
            </select>
            <InfoHint
              hint="helper-grid-step"
              label="grid snap step"
              popId={hintIdFor('helper-grid-step')}
            />
          </div>
        </HoverMenu>
      </div>
      <div className="group" role="group" aria-label="Rotation step">
        <FieldLabel htmlFor="rotation-step" hint="rotate-by">
          Rotate by
        </FieldLabel>
        <select
          id="rotation-step"
          aria-describedby={hintIdFor('rotation-step')}
          data-testid="rotation-step"
          value={rotationStep}
          onChange={(e) =>
            useUiStore.getState().setRotationStep(Number(e.target.value) as typeof rotationStep)
          }
        >
          <option value={1}>1°</option>
          <option value={15}>15°</option>
          <option value={90}>90°</option>
        </select>
      </div>
      <div className="group" role="group" aria-label="Layout">
        <label htmlFor="layout-mode">Layout</label>
        <select
          id="layout-mode"
          data-testid="layout-mode"
          value={layoutMode}
          onChange={(e) => useLayoutStore.getState().setMode(e.target.value as LayoutMode)}
          onKeyDown={(e) => {
            // The global shortcuts ignore a focused select, so Escape is handled here.
            if (e.key !== 'Escape') return;
            e.preventDefault();
            escapeKey();
          }}
        >
          {MODES.map((m) => (
            <option key={m} value={m}>
              {MODE_NAMES[m]}
            </option>
          ))}
        </select>
      </div>
      <div className="group" role="group" aria-label="Appearance">
        <span>Theme</span>
        <div className="theme-switch" role="group" aria-label="Theme" data-testid="theme-select">
          {THEMES.map(({ pref, title, label, icon }) => (
            <button
              type="button"
              key={pref}
              data-testid={`theme-${pref}`}
              aria-pressed={themePref === pref}
              aria-label={label}
              title={title}
              onClick={() => useUiStore.getState().setThemePref(pref)}
            >
              {icon ?? 'Auto'}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}

/** The project's place and north angle, with a short built-in list of cities (no network). */
function SiteMenu() {
  const site = useProjectStore((s) => s.project.site);
  const city = cityAt(site.lat, site.lng);
  return (
    <HoverMenu label="Site" panelLabel="Site" buttonTestId="site-menu" panelTestId="site-panel">
      <div className="field">
        <FieldLabel htmlFor="site-city" hint="site-city">
          Place
        </FieldLabel>
        <select
          id="site-city"
          aria-describedby={hintIdFor('site-city')}
          data-testid="site-city"
          value={city?.name ?? 'custom'}
          onChange={(e) => {
            const c = CITIES.find((x) => x.name === e.target.value);
            if (c) setSite({ lat: c.lat, lng: c.lng });
          }}
        >
          {CITIES.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
          {!city && <option value="custom">Custom</option>}
        </select>
      </div>
      <NumberField
        label="Latitude"
        hint="site-lat"
        testId="site-lat"
        suffix="°"
        value={site.lat}
        onCommit={(lat) => setSite({ lat })}
      />
      <NumberField
        label="Longitude"
        hint="site-lng"
        testId="site-lng"
        suffix="°"
        value={site.lng}
        onCommit={(lng) => setSite({ lng })}
      />
      <NumberField
        label="North"
        hint="site-north"
        testId="site-north"
        suffix="°"
        value={site.northDeg}
        onCommit={(northDeg) => setSite({ northDeg })}
      />
    </HoverMenu>
  );
}
