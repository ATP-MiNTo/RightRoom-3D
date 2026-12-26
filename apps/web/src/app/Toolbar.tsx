import { Fragment, lazy, Suspense, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type LengthMode, type Tool } from '../store/uiStore';
import type { HelperSettings } from '@rp/geometry';
import { LengthField } from './fields';
import { MODES, MODE_NAMES, type LayoutMode } from './layout';
import { useLayoutStore } from './layoutStore';
import { escapeKey } from './shortcuts';
import { canUndoAt } from '../store/history';
import { HoverMenu } from './HoverMenu';
import { HistoryMenu } from './HistoryMenu';
import { EnvironmentMenu, LightingMenu } from './LightingMenu';
import { ExportMenu } from './ExportMenu';
import { ObjectMenu } from './ObjectMenu';
import { OpeningMenu } from './OpeningMenu';
import { ThemeSwitch } from './ThemeSwitch';
import type { HintKey } from './hints';
import { CheckWithHint, FieldLabel, hintIdFor, InfoHint } from './InfoHint';
import {
  BeamIcon,
  CeilingIcon,
  ColumnIcon,
  LogIcon,
  MaterialsIcon,
  MeasureIcon,
  RedoIcon,
  SelectIcon,
  UndoIcon,
  WallIcon,
} from './icons';

const HistoryPanel = lazy(() => import('./HistoryPanel'));

const TOOLS: { tool: Tool; label: string; key: string; Icon: ComponentType }[] = [
  { tool: 'select', label: 'Select', key: 'V', Icon: SelectIcon },
  { tool: 'wall', label: 'Wall', key: 'W', Icon: WallIcon },
  { tool: 'column', label: 'Column', key: 'C', Icon: ColumnIcon },
  { tool: 'beam', label: 'Beam', key: 'B', Icon: BeamIcon },
  { tool: 'ceiling', label: 'Ceiling', key: 'S', Icon: CeilingIcon },
  { tool: 'measure', label: 'Measure', key: 'M', Icon: MeasureIcon },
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
  const skyFolded = useUiStore((s) => s.skyFolded);
  const ceilingHeight = useUiStore((s) => s.ceilingHeight);
  const planGrid = useUiStore((s) => s.planGrid);
  const lengthMode = useUiStore((s) => s.lengthMode);
  const helpers = useUiStore((s) => s.helpers);
  const helpersOn = HELPERS.filter((h) => helpers[h.key]).length;
  const rotationStep = useUiStore((s) => s.rotationStep);
  const canUndo = useProjectStore((s) => canUndoAt(s.history));
  const canRedo = useProjectStore((s) => s.history.cursor < s.history.lastSeq);
  const name = useProjectStore((s) => s.project.name);
  const layoutMode = useLayoutStore((s) => s.mode);
  const [historyLog, setHistoryLog] = useState(false);

  const extra = tool === 'ceiling' || skyFolded;

  return (
    <header className="toolbar" role="toolbar" aria-label="Tools" data-extra={extra || undefined}>
      <div className="toolbar-row">
        <div className="group project-group" role="group" aria-label="Project">
          <button type="button" data-testid="open-projects" onClick={onProjects} title="Projects">
            <span className="project-name">{name}</span>
          </button>
          <button
            type="button"
            data-testid="undo"
            disabled={!canUndo}
            onClick={() => useProjectStore.getState().undo()}
            title="Undo (Ctrl+Z)"
          >
            <UndoIcon />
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
            <RedoIcon />
            Redo
          </button>
          <button
            type="button"
            data-testid="history-log"
            aria-pressed={historyLog}
            onClick={() => setHistoryLog((v) => !v)}
            title="History log: revert or restore any change"
          >
            <LogIcon />
            Log
          </button>
          <ExportMenu />
        </div>
        <div className="group row-label" role="group" aria-label="Layout">
          <label htmlFor="layout-mode">Layout</label>
          <select
            id="layout-mode"
            data-testid="layout-mode"
            title="Layout"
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
        <div className="group row-label" role="group" aria-label="Appearance">
          <span>Theme</span>
          <ThemeSwitch />
        </div>
      </div>
      {historyLog &&
        // A dialog, so it lives outside the toolbar's markup.
        createPortal(
          <Suspense fallback={null}>
            <HistoryPanel onClose={() => setHistoryLog(false)} />
          </Suspense>,
          document.body,
        )}
      <div className="toolbar-row">
        <div className="group" role="group" aria-label="Drawing tools">
          {TOOLS.map(({ tool: t, label, key, Icon }) => (
            <Fragment key={t}>
              <button
                type="button"
                data-testid={`tool-${t}`}
                aria-pressed={tool === t}
                className={tool === t ? 'active' : ''}
                title={`${label} (${key})`}
                onClick={() => useUiStore.getState().setTool(t)}
              >
                <Icon />
                <span className="tool-label">{label}</span>
              </button>
              {t === 'wall' && (
                <>
                  <OpeningMenu family="door" />
                  <OpeningMenu family="window" />
                </>
              )}
            </Fragment>
          ))}
        </div>
        <span className="divider" aria-hidden="true" />
        <div className="group" role="group" aria-label="Add object">
          <ObjectMenu onLibrary={onLibrary} />
          <button
            type="button"
            data-testid="open-materials"
            title="Materials"
            onClick={onMaterials}
          >
            <MaterialsIcon className="compact-only" />
            <span className="compact-label">Materials</span>
          </button>
        </div>
        <div className="group" role="group" aria-label="Lighting">
          <LightingMenu />
          {skyFolded && <EnvironmentMenu />}
        </div>
        <div className="toolbar-end">
          <div className="group row-label" role="group" aria-label="Grid">
            <FieldLabel htmlFor="grid-step" hint="grid">
              Grid
            </FieldLabel>
            <select
              id="grid-step"
              aria-describedby={hintIdFor('grid-step')}
              data-testid="grid-step"
              title="Grid"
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
          <div className="group row-label" role="group" aria-label="Length mode">
            <FieldLabel htmlFor="length-mode" hint="length-mode">
              Lengths
            </FieldLabel>
            <select
              id="length-mode"
              aria-describedby={hintIdFor('length-mode')}
              data-testid="length-mode"
              title="Lengths"
              value={lengthMode}
              onChange={(e) => useUiStore.getState().setLengthMode(e.target.value as LengthMode)}
            >
              <option value="inner">Room face</option>
              <option value="centre">Centre line</option>
            </select>
          </div>
          <div className="group" role="group" aria-label="Placement helpers">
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
                <span>Grid step</span>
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
          <div className="group row-label" role="group" aria-label="Rotation step">
            <FieldLabel htmlFor="rotation-step" hint="rotate-by">
              Rotate by
            </FieldLabel>
            <select
              id="rotation-step"
              aria-describedby={hintIdFor('rotation-step')}
              data-testid="rotation-step"
              title="Rotate by"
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
          {tool === 'ceiling' && (
            <div className="tool-height">
              <LengthField
                label="Section height"
                hint="ceiling-new-height"
                value={ceilingHeight}
                testId="ceiling-tool-height"
                onCommit={(mm) => useUiStore.getState().setCeilingHeight(mm)}
              />
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
