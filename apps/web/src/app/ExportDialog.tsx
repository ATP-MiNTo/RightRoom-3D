import { useId, useState, type ReactNode } from 'react';
import {
  PLAN_DPIS,
  PLAN_SCALES,
  exportFileName,
  type PaperSize,
  type PlanScale,
} from '../export/paper';
import { preparePlanExport, renderPlanFile } from '../export/planExport';
import { checkShotSize, SHOT_PRESETS, type ShotPreset } from '../export/viewShot';
import { CaptureError, viewCapture } from '../viewport3d/captureRegistry';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { MessageBanner } from './MessageBanner';
import { downloadFile } from './projectFile';
import { downloadsNote } from '../update/downloads-note';

export type ExportKind = 'plan' | 'view';

const say = (m: string) => useUiStore.getState().setMessage(m);
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Row({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

/** Downloads the plan as PNG or PDF. Reads the project once, on Export; nothing here subscribes to it. */
async function runPlan(opts: Parameters<typeof preparePlanExport>[2]): Promise<void> {
  const { project, derived } = useProjectStore.getState();
  const now = new Date();
  const prepared = preparePlanExport(project, derived, opts, now);
  if (!prepared) {
    say('There is nothing to export yet: draw some walls first.');
    return;
  }
  say(`Exporting the plan as ${opts.format.toUpperCase()}…`);
  try {
    const file = await renderPlanFile(prepared, opts.format, project.name, now);
    downloadFile(file.fileName, file.bytes, file.type);
    say([`Exported the plan as ${file.fileName}.`, ...file.notes].join(' ') + downloadsNote());
  } catch (e) {
    say(`Could not export the plan: ${why(e)}`);
  }
}

async function runView(width: number, height: number): Promise<void> {
  const capture = viewCapture.capture;
  if (!capture) {
    say('Show the 3D view to take a screenshot of it.');
    return;
  }
  say(`Rendering a ${width} x ${height} screenshot…`);
  try {
    const blob = await capture(width, height);
    const name = exportFileName(useProjectStore.getState().project.name, 'view', 'png');
    downloadFile(name, new Uint8Array(await blob.arrayBuffer()), 'image/png');
    say(`Saved the 3D view as ${name} (${width} x ${height}).${downloadsNote()}`);
  } catch (e) {
    say(
      e instanceof CaptureError
        ? `Could not take the screenshot: ${e.message}`
        : `Could not take the screenshot (${why(e)}).`,
    );
  }
}

function PlanForm({ busy, run }: { busy: boolean; run: (job: () => Promise<void>) => void }) {
  const lengthMode = useUiStore((s) => s.lengthMode);
  const [format, setFormat] = useState<'png' | 'pdf'>('png');
  const [paper, setPaper] = useState<PaperSize>('A4');
  const [scale, setScale] = useState<PlanScale>(50);
  const [dpi, setDpi] = useState<number>(150);
  const [ceilings, setCeilings] = useState(false);
  const [lamps, setLamps] = useState(false);
  return (
    <>
      <Row label="Format">
        {(id) => (
          <select
            id={id}
            data-testid="export-format"
            value={format}
            onChange={(e) => setFormat(e.target.value as 'png' | 'pdf')}
          >
            <option value="png">PNG image</option>
            <option value="pdf">PDF document</option>
          </select>
        )}
      </Row>
      <Row label="Paper">
        {(id) => (
          <select
            id={id}
            data-testid="export-paper"
            value={paper}
            onChange={(e) => setPaper(e.target.value as PaperSize)}
          >
            <option value="A4">A4</option>
            <option value="A3">A3</option>
          </select>
        )}
      </Row>
      <Row label="Scale">
        {(id) => (
          <select
            id={id}
            data-testid="export-scale"
            value={String(scale)}
            onChange={(e) => setScale(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
          >
            {PLAN_SCALES.map((s) => (
              <option key={s} value={s}>
                1:{s}
              </option>
            ))}
            <option value="fit">Fit to page</option>
          </select>
        )}
      </Row>
      <Row label="Resolution">
        {(id) => (
          <select
            id={id}
            data-testid="export-dpi"
            value={dpi}
            onChange={(e) => setDpi(Number(e.target.value))}
          >
            {PLAN_DPIS.map((d) => (
              <option key={d} value={d}>
                {d} dpi
              </option>
            ))}
          </select>
        )}
      </Row>
      <label className="check">
        <input
          type="checkbox"
          data-testid="export-ceilings"
          checked={ceilings}
          onChange={(e) => setCeilings(e.target.checked)}
        />
        Ceiling heights
      </label>
      <label className="check">
        <input
          type="checkbox"
          data-testid="export-lamps"
          checked={lamps}
          onChange={(e) => setLamps(e.target.checked)}
        />
        Lamps
      </label>
      <p className="hint">
        Orientation follows the drawing. Wall lengths are{' '}
        {lengthMode === 'centre' ? 'centre-line' : 'room-face'} lengths, as the Lengths setting
        shows them. Only objects with “Include in plan export” ticked are drawn, from each room’s
        active design.
      </p>
      <div className="dialog-actions">
        <button
          type="button"
          data-testid="export-run"
          disabled={busy}
          onClick={() =>
            run(() => runPlan({ format, paper, scale, dpi, ceilings, lamps, lengthMode }))
          }
        >
          Export {format.toUpperCase()}
        </button>
      </div>
    </>
  );
}

function ViewForm({ busy, run }: { busy: boolean; run: (job: () => Promise<void>) => void }) {
  const [preset, setPreset] = useState<ShotPreset>('hd');
  const [width, setWidth] = useState('2560');
  const [height, setHeight] = useState('1440');
  const size =
    preset === 'custom'
      ? checkShotSize(Number(width), Number(height))
      : ({ ok: true, ...SHOT_PRESETS[preset] } as const);
  return (
    <>
      <Row label="Size">
        {(id) => (
          <select
            id={id}
            data-testid="shot-size"
            value={preset}
            onChange={(e) => setPreset(e.target.value as ShotPreset)}
          >
            {(Object.keys(SHOT_PRESETS) as (keyof typeof SHOT_PRESETS)[]).map((k) => (
              <option key={k} value={k}>
                {SHOT_PRESETS[k].label}
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
        )}
      </Row>
      {preset === 'custom' && (
        <>
          <Row label="Width (px)">
            {(id) => (
              <input
                id={id}
                data-testid="shot-width"
                inputMode="numeric"
                value={width}
                onChange={(e) => setWidth(e.target.value)}
              />
            )}
          </Row>
          <Row label="Height (px)">
            {(id) => (
              <input
                id={id}
                data-testid="shot-height"
                inputMode="numeric"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
              />
            )}
          </Row>
        </>
      )}
      {!size.ok && (
        <p className="warn" data-testid="shot-size-error">
          {size.message}
        </p>
      )}
      <p className="hint">
        The screenshot shows the current camera, lighting and quality level, with compare ghosts
        when compare is on. Selection outlines are left out.
      </p>
      <div className="dialog-actions">
        <button
          type="button"
          data-testid="export-run"
          disabled={busy || !size.ok}
          onClick={() => {
            if (size.ok) run(() => runView(size.width, size.height));
          }}
        >
          Save PNG
        </button>
      </div>
    </>
  );
}

/** The Export plan and Export view dialog. Desktop only; opened from the toolbar's Export menu. */
export default function ExportDialog({ kind, onClose }: { kind: ExportKind; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const run = (job: () => Promise<void>) => {
    setBusy(true);
    void job().finally(() => setBusy(false));
  };
  const title = kind === 'plan' ? 'Export plan' : 'Export view';
  return (
    <div
      className="dialog export-dialog"
      role="dialog"
      aria-label={title}
      data-testid="export-dialog"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <h3>{title}</h3>
      {kind === 'plan' ? <PlanForm busy={busy} run={run} /> : <ViewForm busy={busy} run={run} />}
      <MessageBanner />
      <div className="dialog-actions">
        <button type="button" data-testid="export-close" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
