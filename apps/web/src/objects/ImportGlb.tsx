import { scaleFromTarget } from '@rp/geometry';
import { newId, type Part } from '@rp/schema';
import { formatLengthValue, roundMm, tryParseLength } from '@rp/units';
import { useRef, useState, type RefObject } from 'react';
import { Dialog } from '../app/Dialog';
import type { HintKey } from '../app/hints';
import { CheckWithHint, FieldLabel, hintIdFor } from '../app/InfoHint';
import { cacheAsset, putAsset } from '../persistence/assets';
import { getDb } from '../persistence/db';
import { guarded } from '../persistence/storage';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { addImported } from './importObject';
import { TRIANGLE_LIMIT, inspectGlb, type GlbInfo } from './glbImport';

const GLB_HINTS: Record<'w' | 'd' | 'h', HintKey> = {
  w: 'glb-width',
  d: 'glb-depth',
  h: 'glb-height',
};

interface Pending {
  name: string;
  data: ArrayBuffer;
  info: GlbInfo;
}

/**
 * The hidden file input plus a dialog to type the real W x D x H before the model is placed. It
 * has no button of its own: the caller opens the picker through `inputRef` (a menu item that is
 * not always mounted cannot hold this state itself).
 */
export function ImportGlb({ inputRef }: { inputRef?: RefObject<HTMLInputElement | null> }) {
  const own = useRef<HTMLInputElement>(null);
  const input = inputRef ?? own;
  const [pending, setPending] = useState<Pending | null>(null);
  const [fields, setFields] = useState({ w: '', d: '', h: '' });
  const [keepRatio, setKeepRatio] = useState(true);
  const [error, setError] = useState('');

  const open = async (file: File) => {
    setError('');
    if (!file.name.toLowerCase().endsWith('.glb')) {
      useUiStore
        .getState()
        .setMessage(
          'Only embedded .glb files can be imported. Convert other formats to GLB first.',
        );
      return;
    }
    try {
      const data = await file.arrayBuffer();
      const info = await inspectGlb(data);
      setPending({ name: file.name.replace(/\.glb$/i, ''), data, info });
      setFields({
        w: formatLengthValue(roundMm(info.bounds.w * 1000)),
        d: formatLengthValue(roundMm(info.bounds.d * 1000)),
        h: formatLengthValue(roundMm(info.bounds.h * 1000)),
      });
    } catch (e) {
      useUiStore
        .getState()
        .setMessage(
          `Could not read that model: ${e instanceof Error ? e.message : 'unknown error'}`,
        );
    }
  };

  const edit = (axis: 'w' | 'd' | 'h', text: string) => {
    if (!pending) return;
    const typed = tryParseLength(text);
    if (!keepRatio || typed === null) return setFields({ ...fields, [axis]: text });
    try {
      const s = scaleFromTarget(pending.info.bounds, { [axis]: typed }, true);
      setFields({
        w: formatLengthValue(s.w),
        d: formatLengthValue(s.d),
        h: formatLengthValue(s.h),
        [axis]: text,
      });
    } catch {
      setFields({ ...fields, [axis]: text });
    }
  };

  const confirm = async () => {
    if (!pending) return;
    const w = tryParseLength(fields.w);
    const d = tryParseLength(fields.d);
    const h = tryParseLength(fields.h);
    if (w === null || d === null || h === null || w <= 0 || d <= 0 || h <= 0) {
      setError('Enter all three sizes as lengths, for example 200, 90 and 85.');
      return;
    }
    let size;
    try {
      size = scaleFromTarget(pending.info.bounds, { w, d, h }, false);
    } catch (e) {
      setError(
        e instanceof RangeError
          ? `${e.message}, so it cannot be scaled to a real size. Use a model with volume.`
          : 'This model cannot be scaled to that size.',
      );
      return;
    }
    setError('');
    const hash = await guarded('Could not store the model', () =>
      putAsset(getDb(), pending.data, 'model/gltf-binary'),
    );
    const assetId = hash ?? newId();
    if (!hash) cacheAsset(assetId, pending.data);
    const part: Omit<Part, 'id' | 'objectId'> = {
      name: pending.name,
      shape: { kind: 'mesh', assetId, size: { x: size.w, y: size.h, z: size.d } },
      position: { x: 0, y: roundMm(size.h / 2), z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      resize: {
        x: { mode: 'stretch', anchor: 'min' },
        y: { mode: 'stretch', anchor: 'min' },
        z: { mode: 'stretch', anchor: 'min' },
      },
    };
    const id = addImported(pending.name, part);
    if (id) useUiStore.getState().select('object', [id]);
    setPending(null);
    if (input.current) input.current.value = '';
  };

  const heavy = pending && pending.info.triangles > TRIANGLE_LIMIT;
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".glb,model/gltf-binary"
        aria-label="Import GLB"
        data-testid="import-glb-input"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void open(f);
        }}
      />
      {pending && (
        <Dialog
          className="glb-dialog"
          label="Import model"
          title={<>Real size of “{pending.name}”</>}
          onClose={() => setPending(null)}
          data-testid="glb-dialog"
          footer={
            <>
              <button type="button" onClick={() => setPending(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="primary"
                data-testid="glb-confirm"
                onClick={() => void confirm()}
              >
                Place model
              </button>
            </>
          }
        >
          {(['w', 'd', 'h'] as const).map((axis) => (
            <div className="field" key={axis}>
              <FieldLabel htmlFor={`glb-${axis}`} hint={GLB_HINTS[axis]}>
                {{ w: 'Width (W)', d: 'Depth (D)', h: 'Height (H)' }[axis]}
              </FieldLabel>
              <input
                id={`glb-${axis}`}
                aria-describedby={hintIdFor(`glb-${axis}`)}
                data-testid={`glb-${axis}`}
                value={fields[axis]}
                onChange={(e) => edit(axis, e.target.value)}
              />
              <span className="unit">cm</span>
            </div>
          ))}
          <CheckWithHint hint="glb-keep-ratio" label="keep proportions" controlId="glb-keep-ratio">
            <label className="check">
              <input
                type="checkbox"
                id="glb-keep-ratio"
                aria-describedby={hintIdFor('glb-keep-ratio')}
                data-testid="glb-keep-ratio"
                checked={keepRatio}
                onChange={(e) => setKeepRatio(e.target.checked)}
              />
              Keep proportions
            </label>
          </CheckWithHint>
          <p data-testid="glb-triangles">{pending.info.triangles.toLocaleString()} triangles</p>
          {heavy && (
            <p className="warn" role="alert">
              This model has more than 100,000 triangles and may slow the view down.
              <button type="button" disabled title="Simplifying on import is not available yet">
                Simplify
              </button>
            </p>
          )}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}

export const projectHasRoom = (): boolean =>
  Object.keys(useProjectStore.getState().project.rooms).length > 0;
