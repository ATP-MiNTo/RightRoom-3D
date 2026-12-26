import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { DEFAULT_ROUGHNESS } from '@rp/schema';
import { PHOTO_ACCEPT } from '../materials/photoImport';
import { useSwatchBackground } from '../materials/thumbnails';
import { uploadPhoto } from '../materials/uploadPhoto';
import { useUiStore } from '../store/uiStore';
import {
  addColorMaterial,
  materialColorHex,
  removeMaterial,
  renameMaterial,
  selectMaterialIds,
  updateMaterial,
  useMaterial,
  useMaterials,
} from '../store/materialStore';
import { askConfirm } from './ask';
import { Dialog } from './Dialog';

const HEX = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_HEX = '#cccccc';
const SAVE_DELAY_MS = 250;

/** Collects rapid changes (a slider drag, a colour picker) into one trailing save, flushed on unmount. */
function useTrailingSave<T>(save: (value: T) => void) {
  const saveRef = useRef(save);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ value: T } | null>(null);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (p) saveRef.current(p.value);
  }, []);
  const schedule = useCallback(
    (value: T) => {
      pending.current = { value };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush],
  );
  useEffect(() => flush, [flush]);
  return { schedule, flush };
}

function ColourFields({
  id,
  hex,
  label,
  onEdit,
  onCommit,
}: {
  id: string;
  hex: string;
  label: string;
  /** Called on every edit; `valid` says whether `value` is a complete #rrggbb. */
  onEdit: (value: string, valid: boolean) => void;
  onCommit?: () => void;
}) {
  const [text, setText] = useState(hex);
  const [seen, setSeen] = useState(hex);
  if (hex !== seen) {
    setSeen(hex);
    setText(hex);
  }
  const apply = (value: string) => {
    setText(value);
    onEdit(value.toLowerCase(), HEX.test(value));
  };
  return (
    <>
      <input
        type="color"
        aria-label={`${label} picker`}
        data-testid={`${id}-picker`}
        value={HEX.test(text) ? text.toLowerCase() : hex}
        onChange={(e) => apply(e.target.value)}
        onBlur={onCommit}
      />
      <input
        type="text"
        className="hex-input"
        aria-label={`${label} hex`}
        data-testid={`${id}-hex`}
        value={text}
        maxLength={7}
        spellCheck={false}
        aria-invalid={!HEX.test(text)}
        onChange={(e) => apply(e.target.value)}
        onBlur={() => {
          if (!HEX.test(text)) setText(hex);
          onCommit?.();
        }}
      />
    </>
  );
}

const MaterialRow = memo(function MaterialRow({ id }: { id: string }) {
  const material = useMaterial(id);
  const [name, setName] = useState<string | null>(null);
  const [roughness, setRoughness] = useState<number | null>(null);
  const roughSave = useTrailingSave((value: number) => {
    void updateMaterial(id, { roughness: value }).then(() =>
      setRoughness((cur) => (cur === value ? null : cur)),
    );
  });
  const hexSave = useTrailingSave((hex: string) => {
    const current = useMaterials.getState().items[id];
    if (current?.source.kind !== 'color' || current.source.hex === hex) return;
    void updateMaterial(id, { source: { kind: 'color', hex } });
  });
  const swatchBackground = useSwatchBackground(material);
  if (!material) return null;
  const hex = materialColorHex(material);
  const swatch = swatchBackground ?? hex;
  const isColour = material.source.kind === 'color';
  const shownName = name ?? material.name;
  const commitName = () => {
    if (name !== null && name.trim() && name.trim() !== material.name)
      void renameMaterial(id, name);
    setName(null);
  };
  return (
    <li className="material-row" data-testid="material-row" data-material-id={id}>
      <span
        className="swatch"
        style={{ background: swatch }}
        data-testid={`material-swatch-${id}`}
      />
      <input
        type="text"
        className="material-name"
        aria-label="Material name"
        data-testid={`material-name-${id}`}
        value={shownName}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') setName(null);
        }}
      />
      <label className="rough">
        Matte
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          aria-label="Roughness"
          data-testid={`material-roughness-${id}`}
          value={1 - (roughness ?? material.roughness)}
          onBlur={roughSave.flush}
          onChange={(e) => {
            const value = 1 - Number(e.target.value);
            setRoughness(value);
            roughSave.schedule(value);
          }}
        />
        Gloss
      </label>
      <div className="material-colour">
        {isColour ? (
          <ColourFields
            id={`material-${id}`}
            hex={hex}
            label="Colour"
            onEdit={(value, valid) => valid && hexSave.schedule(value)}
            onCommit={hexSave.flush}
          />
        ) : (
          <>
            <span className="hint">Photo</span>
            <button
              type="button"
              data-testid={`material-calibrate-${id}`}
              onClick={() => {
                if (material.source.kind === 'photo')
                  useUiStore.getState().openCalibration({
                    originalAssetId: material.source.originalAssetId,
                    materialId: id,
                  });
              }}
            >
              Calibrate again
            </button>
          </>
        )}
      </div>
      <button
        type="button"
        data-testid={`material-delete-${id}`}
        onClick={() => {
          void askConfirm(`Delete “${material.name}”?`).then((ok) => {
            if (ok && useMaterials.getState().items[id]) void removeMaterial(id);
          });
        }}
      >
        Delete
      </button>
    </li>
  );
});

export default function MaterialsDialog({ onClose }: { onClose: () => void }) {
  const items = useMaterials((s) => s.items);
  const ids = useMemo(() => selectMaterialIds(items), [items]);
  const [name, setName] = useState('');
  const [hex, setHex] = useState(DEFAULT_HEX);
  const canAdd = name.trim() !== '' && HEX.test(hex);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  /** Stores the photo and opens the calibration popup; only the first file is used. */
  const upload = async (files: FileList | File[] | null) => {
    const list = files ? Array.from(files) : [];
    const file = list[0];
    if (!file || busy) return;
    setBusy(true);
    setUploadError(null);
    const result = await uploadPhoto(file);
    setBusy(false);
    if (!result.ok) {
      setUploadError(result.error);
      return;
    }
    if (list.length > 1)
      setUploadError('Only the first photo was opened. Upload the others one at a time.');
    useUiStore.getState().openCalibration({
      originalAssetId: result.originalAssetId,
      name: result.name,
    });
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void upload(e.dataTransfer.files);
  };

  return (
    <Dialog
      className="materials-dialog"
      label="Materials"
      title="Materials"
      onClose={onClose}
      data-testid="materials-dialog"
      data-dragging={dragging || undefined}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {ids.length === 0 ? (
        <p className="hint" data-testid="materials-empty">
          No materials yet.
        </p>
      ) : (
        <ul>
          {ids.map((id) => (
            <MaterialRow key={id} id={id} />
          ))}
        </ul>
      )}
      <div className="field material-upload">
        <label htmlFor="photo-upload">New photo material</label>
        <div className="file-picker">
          <input
            id="photo-upload"
            type="file"
            accept={PHOTO_ACCEPT}
            data-testid="photo-upload"
            disabled={busy}
            onChange={(e) => {
              void upload(e.target.files);
              e.target.value = '';
            }}
          />
          <span className="button" aria-hidden="true">
            Choose photo…
          </span>
        </div>
        <p className="hint">
          {busy
            ? 'Reading the photo…'
            : 'JPG, PNG, WebP or HEIC. Choose a file, or drop one on this window.'}
        </p>
        {uploadError && (
          <p className="warn" role="alert" data-testid="upload-error">
            {uploadError}
          </p>
        )}
      </div>
      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canAdd) return;
          void addColorMaterial(name, hex, DEFAULT_ROUGHNESS).then((added) => {
            if (added) {
              setName('');
              setHex(DEFAULT_HEX);
            }
          });
        }}
      >
        <label htmlFor="new-material">New colour fill</label>
        <div className="field-pair">
          <input
            id="new-material"
            data-testid="new-material-name"
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <ColourFields
            id="new-material"
            hex={hex}
            label="New colour"
            onEdit={(value) => setHex(value)}
          />
          <button type="submit" data-testid="add-material" disabled={!canAdd}>
            Add
          </button>
        </div>
      </form>
    </Dialog>
  );
}
