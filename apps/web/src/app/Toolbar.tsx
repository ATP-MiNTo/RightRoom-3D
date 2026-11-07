import { useProjectStore } from '../store/projectStore';
import { useUiStore, type Tool } from '../store/uiStore';
import { ImportGlb } from '../objects/ImportGlb';
import { addPreset } from '../objects/actions';
import { defaultPlacement } from '../objects/defaultPlacement';
import { PRESET_LABELS, type PresetId } from '../objects/presets';
import type { OpeningKind } from '@rp/schema';
import type { HelperSettings } from '@rp/geometry';
import { LengthField } from './fields';
import { MODES, MODE_NAMES, type LayoutMode } from './layout';
import { useLayoutStore } from './layoutStore';
import { escapeKey } from './shortcuts';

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
  shortcut: string;
}[] = [
  { key: 'surfaceSnap', label: 'Surface snap', shortcut: '1' },
  { key: 'edgeSnap', label: 'Edge snap', shortcut: '2' },
  { key: 'alignGuides', label: 'Alignment guides', shortcut: '3' },
  { key: 'gridSnap', label: 'Grid snap', shortcut: '4' },
  { key: 'clearance', label: 'Clearance zones', shortcut: '5' },
  { key: 'collision', label: 'Collision warning', shortcut: '6' },
];

const OPENING_KINDS: [OpeningKind, string][] = [
  ['swingDoor', 'Swing door'],
  ['slidingDoor', 'Sliding door'],
  ['doubleDoor', 'Double door'],
  ['fixedWindow', 'Fixed window'],
  ['casementWindow', 'Casement window'],
  ['slidingWindow', 'Sliding window'],
];

const PRESETS: PresetId[] = ['box', 'cylinder', 'lshape', 'panel', 'wedge', 'cabinet', 'shelf'];

export function Toolbar({
  onProjects,
  onLibrary,
}: {
  onProjects: () => void;
  onLibrary: () => void;
}) {
  const tool = useUiStore((s) => s.tool);
  const openingKind = useUiStore((s) => s.openingKind);
  const ceilingHeight = useUiStore((s) => s.ceilingHeight);
  const planGrid = useUiStore((s) => s.planGrid);
  const helpers = useUiStore((s) => s.helpers);
  const rotationStep = useUiStore((s) => s.rotationStep);
  const canUndo = useProjectStore((s) => s.history.cursor > 0);
  const canRedo = useProjectStore((s) => s.history.cursor < s.history.lastSeq);
  const name = useProjectStore((s) => s.project.name);
  const layoutMode = useLayoutStore((s) => s.mode);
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
        <select
          aria-label="Opening type"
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
      )}
      {tool === 'ceiling' && (
        <LengthField
          label="Section height"
          value={ceilingHeight}
          testId="ceiling-tool-height"
          onCommit={(mm) => useUiStore.getState().setCeilingHeight(mm)}
        />
      )}
      <div className="group" role="group" aria-label="Grid">
        <label htmlFor="grid-step">Grid</label>
        <select
          id="grid-step"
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
      </div>
      <div className="group helpers" role="group" aria-label="Placement helpers">
        {HELPERS.map(({ key, label, shortcut }) => (
          <label key={key} className="check" title={`${label} (${shortcut})`}>
            <input
              type="checkbox"
              data-testid={`helper-${key}`}
              checked={helpers[key]}
              onChange={(e) => useUiStore.getState().setHelper(key, e.target.checked)}
            />
            {label}
          </label>
        ))}
        <select
          aria-label="Grid snap step"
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
        <button
          type="button"
          data-testid="helpers-off"
          onClick={() => useUiStore.getState().setAllHelpers(false)}
        >
          All off
        </button>
        <button
          type="button"
          data-testid="helpers-on"
          onClick={() => useUiStore.getState().setAllHelpers(true)}
        >
          All on
        </button>
      </div>
      <div className="group" role="group" aria-label="Rotation step">
        <label htmlFor="rotation-step">Rotate by</label>
        <select
          id="rotation-step"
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
    </header>
  );
}
