import { neutralGain, type Quad } from '@rp/calibration';
import type { CalibrationSettings, ImagePoint } from '@rp/schema';
import { tryParseLength } from '@rp/units';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { cachedAsset, loadAssets, putAssets } from '../persistence/assets';
import { Dialog } from '../app/Dialog';
import { getDb } from '../persistence/db';
import { guarded } from '../persistence/storage';
import {
  addPhotoMaterial,
  updatePhotoMaterial,
  useMaterial,
  type PhotoMaterialInput,
} from '../store/materialStore';
import { CalibrationControls } from './CalibrationControls';
import {
  createCalibrationEngine,
  type CalibrationEngine,
  type PreviewFrame,
} from './calibrationClient';
import {
  defaultSettings,
  initialDraft,
  realSizeOf,
  sizeFromDraftLine,
  type Draft,
} from './calibrationDraft';
import { decodeToCanvas } from './photoCanvas';
import { PhotoView, type PhotoMode } from './PhotoView';
import { SamplePreview } from './SamplePreview';

const PREVIEW_DELAY_MS = 60;
const PICK_RADIUS = 4;

export interface CalibrationDialogProps {
  /** The stored original photo. */
  originalAssetId: string;
  /** Set when calibrating an existing photo material again. */
  materialId?: string;
  /** Name suggested for a new material. */
  name?: string;
  onClose: () => void;
}

/** Follows a drawn line: the size comes from the line while it has a valid length. */
function reconcile(d: Draft, imageW: number, imageH: number): Draft {
  const size = sizeFromDraftLine(d, imageW, imageH);
  return size ? { ...d, ...size } : d;
}

/**
 * The calibration popup: the photo with its corner handles on the left, a live before/after
 * preview on a sample surface and the controls on the right. Opens on every upload and from
 * "Calibrate again". Nothing is stored until Save.
 */
export default function CalibrationDialog({
  originalAssetId,
  materialId,
  name: nameHint,
  onClose,
}: CalibrationDialogProps) {
  const existing = useMaterial(materialId);
  const [initial] = useState(() => initialDraft(existing, nameHint));
  const [draft, setDraft] = useState<Draft>(initial);
  const [mode, setMode] = useState<PhotoMode>('corners');
  const engineRef = useRef<CalibrationEngine | null>(null);
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [frame, setFrame] = useState<PreviewFrame | null>(null);
  const [split, setSplit] = useState(50);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // One worker per open popup. The photo is decoded as a display canvas here and as the working
  // copy in the worker; `source` is only set once both are ready, so every other effect and
  // handler can rely on `engineRef`.
  useEffect(() => {
    const engine = createCalibrationEngine();
    engineRef.current = engine;
    let alive = true;
    void (async () => {
      await loadAssets(getDb(), [originalAssetId]);
      const bytes = cachedAsset(originalAssetId);
      if (!bytes) throw new Error('missing');
      const [canvas] = await Promise.all([decodeToCanvas(bytes), engine.load(bytes)]);
      if (alive) {
        setSource(canvas);
        // a saved line decides the size, and that needs the photo's pixel size
        setDraft((d) => reconcile(d, canvas.width, canvas.height));
      }
    })().catch(() => {
      if (alive)
        setLoadError('This photo could not be opened. Close this window and upload it again.');
    });
    return () => {
      alive = false;
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [originalAssetId]);

  const size = useMemo(
    () => realSizeOf({ width: draft.width, height: draft.height }),
    [draft.width, draft.height],
  );
  const settings = draft.settings;

  // live preview: debounced, and the engine drops answers that a newer request has overtaken
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !source || !size) return;
    let alive = true;
    const timer = setTimeout(() => {
      void engine.preview(settings, size).then((f) => {
        if (alive && f) setFrame(f);
      });
    }, PREVIEW_DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [source, settings, size]);

  const imageW = source?.width ?? 1;
  const imageH = source?.height ?? 1;
  const patch = useCallback((p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p })), []);
  const patchSettings = useCallback(
    (p: Partial<CalibrationSettings>) =>
      setDraft((d) => ({ ...d, settings: { ...d.settings, ...p } })),
    [],
  );

  const setCorners = (corners: Quad) =>
    setDraft((d) =>
      reconcile({ ...d, settings: { ...d.settings, perspective: { corners } } }, imageW, imageH),
    );
  const setLine = (a: ImagePoint, b: ImagePoint) =>
    setDraft((d) => {
      const length = tryParseLength(d.lineLength, 'cm');
      const line = {
        a,
        b,
        length: length && length > 0 ? length : (d.settings.scale.line?.length ?? 1),
      };
      return reconcile({ ...d, settings: { ...d.settings, scale: { line } } }, imageW, imageH);
    });
  const setLineLength = (text: string) =>
    setDraft((d) => {
      const length = tryParseLength(text, 'cm');
      const line = d.settings.scale.line;
      const next: Draft = {
        ...d,
        lineLength: text,
        settings:
          line && length && length > 0
            ? { ...d.settings, scale: { line: { ...line, length } } }
            : d.settings,
      };
      return reconcile(next, imageW, imageH);
    });
  const removeLine = () =>
    setDraft((d) => ({ ...d, lineLength: '', settings: { ...d.settings, scale: {} } }));

  const pick = (p: ImagePoint) => {
    const ctx = source?.getContext('2d');
    if (!source || !ctx) return;
    const cx = Math.round(p.x * source.width - 0.5);
    const cy = Math.round(p.y * source.height - 0.5);
    const x0 = Math.max(0, cx - PICK_RADIUS);
    const y0 = Math.max(0, cy - PICK_RADIUS);
    const w = Math.min(source.width, cx + PICK_RADIUS + 1) - x0;
    const h = Math.min(source.height, cy + PICK_RADIUS + 1) - y0;
    if (w < 1 || h < 1) return;
    const window = ctx.getImageData(x0, y0, w, h);
    const gain = neutralGain(window, { x: 0.5, y: 0.5 }, PICK_RADIUS);
    setDraft((d) => ({
      ...d,
      settings: { ...d.settings, neutralLight: { ...d.settings.neutralLight, picked: p, gain } },
    }));
    setMode('corners');
  };
  const clearPick = () =>
    setDraft((d) => {
      const { picked: _picked, ...rest } = d.settings.neutralLight;
      return {
        ...d,
        settings: { ...d.settings, neutralLight: { ...rest, gain: { r: 1, g: 1, b: 1 } } },
      };
    });

  const lineActive =
    !!source &&
    !!settings.scale.line &&
    (tryParseLength(draft.lineLength, 'cm') ?? 0) > 0 &&
    sizeFromDraftLine(draft, imageW, imageH) !== null;

  const reset = () => {
    setDraft(initialDraft(existing, nameHint));
    setMode('corners');
    setSaveError(null);
  };

  const save = async () => {
    const engine = engineRef.current;
    if (!engine || !size || !draft.name.trim()) return;
    setSaving(true);
    setSaveError(null);
    try {
      // a line without a usable length is not kept
      const lineLength = tryParseLength(draft.lineLength, 'cm');
      const calibration: CalibrationSettings = structuredClone(settings);
      if (!calibration.scale.line || !lineLength || lineLength <= 0) calibration.scale = {};
      else calibration.scale = { line: { ...calibration.scale.line, length: lineLength } };
      const baked = await engine.bake(calibration, size);
      const [albedo, normal] = await Promise.all([
        baked.albedo.arrayBuffer(),
        baked.normal?.arrayBuffer() ?? Promise.resolve(null),
      ]);
      const hashes = await guarded('Could not save the textures', () =>
        putAssets(getDb(), [
          { data: albedo, mime: baked.albedo.type || 'image/webp' },
          ...(normal ? [{ data: normal, mime: baked.normal?.type || 'image/webp' }] : []),
        ]),
      );
      if (!hashes) {
        setSaveError('The textures could not be stored. Free some browser storage and try again.');
        return;
      }
      const input: PhotoMaterialInput = {
        name: draft.name,
        originalAssetId,
        albedoAssetId: hashes[0]!,
        ...(hashes[1] ? { normalAssetId: hashes[1] } : {}),
        realSize: size,
        tiling: draft.tiling,
        calibration,
        roughness: draft.roughness,
      };
      const ok = materialId
        ? await updatePhotoMaterial(materialId, input)
        : (await addPhotoMaterial(input)) !== null;
      if (ok) onClose();
      else setSaveError('The material could not be saved.');
    } catch {
      setSaveError(
        'Calibration failed. Try again, or close this window and upload the photo again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !saving) onClose();
  };
  const canSave = !!source && !!size && draft.name.trim() !== '' && !saving;

  return (
    <Dialog
      className="calibration-dialog"
      label="Calibrate material"
      title="Calibrate material"
      onClose={onClose}
      closeDisabled={saving}
      data-testid="calibration-dialog"
      onKeyDown={onKeyDown}
      footer={
        <>
          <button type="button" data-testid="cal-reset" onClick={reset} disabled={saving}>
            Reset
          </button>
          <button type="button" data-testid="cal-cancel" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            data-testid="cal-save"
            onClick={() => void save()}
            disabled={!canSave}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <div className="field cal-name">
        <label htmlFor="cal-name">Name</label>
        <input
          id="cal-name"
          data-testid="cal-name"
          value={draft.name}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </div>
      {loadError ? (
        <p className="warn" role="alert" data-testid="cal-load-error">
          {loadError}
        </p>
      ) : (
        <div className="cal-body">
          <div className="cal-left">
            {source ? (
              <PhotoView
                source={source}
                mode={mode}
                corners={settings.perspective.corners}
                {...(settings.scale.line ? { line: settings.scale.line } : {})}
                {...(settings.neutralLight.picked ? { picked: settings.neutralLight.picked } : {})}
                onCorners={setCorners}
                onLine={setLine}
                onPick={pick}
              />
            ) : (
              <p className="hint" data-testid="cal-loading">
                Opening the photo…
              </p>
            )}
            <p className="hint cal-tip" data-testid="cal-tip">
              Tip: photograph the material in even, indirect light. Calibration fixes colour cast
              and brightness, not hard shadows or glare.
            </p>
          </div>
          <div className="cal-right">
            <SamplePreview
              photo={source}
              frame={frame}
              size={size}
              tiling={draft.tiling}
              split={split}
              onSplit={setSplit}
            />
            <CalibrationControls
              draft={draft}
              mode={mode}
              lineActive={lineActive}
              photoReady={!!source}
              onMode={setMode}
              onSettings={patchSettings}
              onDraft={patch}
              onWidth={(width) => patch({ width })}
              onHeight={(height) => patch({ height })}
              onLineLength={setLineLength}
              onRemoveLine={removeLine}
              onResetCorners={() => setCorners(defaultSettings().perspective.corners)}
              onClearPick={clearPick}
            />
          </div>
        </div>
      )}
      {saveError && (
        <p className="warn" role="alert" data-testid="cal-save-error">
          {saveError}
        </p>
      )}
    </Dialog>
  );
}
