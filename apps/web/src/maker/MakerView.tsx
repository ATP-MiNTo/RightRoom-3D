import { useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import type { MakerShape } from '@rp/schema';
import { MAKER_MAX_SHAPES } from '@rp/schema';
import { formatLength } from '@rp/units';
import { registerMakerKeys, useAppView } from '../app/appViewStore';
import { askConfirm } from '../app/ask';
import { LengthField, NumberField } from '../app/fields';
import { CloseIcon, DownIcon, UpIcon } from '../app/icons';
import { useLibrary } from '../objects/library/libraryStore';
import { useUiStore } from '../store/uiStore';
import { MakerPreview } from './MakerPreview';
import { makerDirty, useMaker } from './makerStore';
import { saveToLibrary } from './saveMaker';

const KIND_LABEL = { box: 'Box', cylinder: 'Cylinder', sphere: 'Sphere' } as const;
export const DISCARD_MESSAGE = 'Discard your changes to this shape?';

/** Back to the design view, asking first when there are unsaved changes. */
function leave(): void {
  const close = () => useAppView.getState().closeMaker();
  if (!makerDirty()) {
    close();
    return;
  }
  void askConfirm(DISCARD_MESSAGE).then((ok) => {
    if (ok && useAppView.getState().view === 'maker') close();
  });
}

/** Keys the maker owns while open: Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y and Delete. */
export function makerKeyHandler(e: KeyboardEvent): void {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  const maker = useMaker.getState();
  if (mod && key === 'z') {
    e.preventDefault();
    if (e.shiftKey) maker.redo();
    else maker.undo();
  } else if (mod && key === 'y') {
    e.preventDefault();
    maker.redo();
  } else if (!mod && !e.altKey && key === 'delete' && maker.selectedId) {
    e.preventDefault();
    maker.deleteShape(maker.selectedId);
  }
}

function Toolbar({ onSave, status }: { onSave: () => void; status: string }) {
  const canUndo = useMaker((s) => s.past.length > 0);
  const canRedo = useMaker((s) => s.future.length > 0);
  const count = useMaker((s) => s.shapes.length);
  const full = count >= MAKER_MAX_SHAPES;
  const add = (kind: MakerShape['kind']) => useMaker.getState().addShape(kind);
  return (
    <div className="toolbar maker-toolbar" role="toolbar" aria-label="3D maker">
      <div className="toolbar-row">
        <div className="group">
          {(['box', 'cylinder', 'sphere'] as const).map((kind) => (
            <button
              type="button"
              key={kind}
              data-testid={`maker-add-${kind}`}
              disabled={full}
              title={full ? `At most ${MAKER_MAX_SHAPES} shapes` : undefined}
              onClick={() => add(kind)}
            >
              Add {kind}
            </button>
          ))}
        </div>
        <span className="divider" aria-hidden="true" />
        <div className="group">
          <button
            type="button"
            data-testid="maker-undo"
            disabled={!canUndo}
            onClick={() => useMaker.getState().undo()}
          >
            Undo
          </button>
          <button
            type="button"
            data-testid="maker-redo"
            disabled={!canRedo}
            onClick={() => useMaker.getState().redo()}
          >
            Redo
          </button>
        </div>
        <span className="divider" aria-hidden="true" />
        <div className="group">
          <button type="button" className="primary" data-testid="maker-save" onClick={onSave}>
            Save to library
          </button>
          <button type="button" data-testid="maker-back" onClick={leave}>
            Back to design
          </button>
        </div>
        {status && (
          <span className="maker-status" role="alert" data-testid="maker-status">
            {status}
          </span>
        )}
      </div>
    </div>
  );
}

function ShapeList() {
  const shapes = useMaker((s) => s.shapes);
  const selectedId = useMaker((s) => s.selectedId);
  const m = () => useMaker.getState();
  return (
    <section aria-label="Shapes" className="maker-list" data-testid="maker-list">
      <h3>Shapes</h3>
      {shapes.length === 0 && <p className="hint">Add a box, cylinder or sphere to begin.</p>}
      <ul>
        {shapes.map((s, i) => (
          <li key={s.id} aria-current={s.id === selectedId ? 'true' : undefined}>
            <button
              type="button"
              className={s.id === selectedId ? 'maker-row active' : 'maker-row'}
              data-testid={`maker-shape-${i}`}
              aria-pressed={s.id === selectedId}
              onClick={() => m().select(s.id)}
            >
              <span className="maker-swatch" style={{ background: s.color }} aria-hidden="true" />
              {i + 1}. {KIND_LABEL[s.kind]}
            </button>
            <button
              type="button"
              data-testid={`maker-op-${i}`}
              aria-pressed={s.operation === 'subtract'}
              title="Cut this shape out of the shapes above it"
              onClick={() =>
                m().updateShape(s.id, { operation: s.operation === 'add' ? 'subtract' : 'add' })
              }
            >
              Subtract
            </button>
            <button
              type="button"
              className="icon-button"
              data-testid={`maker-up-${i}`}
              aria-label={`Move shape ${i + 1} up`}
              disabled={i === 0}
              onClick={() => m().moveShape(s.id, -1)}
            >
              <UpIcon />
            </button>
            <button
              type="button"
              className="icon-button"
              data-testid={`maker-down-${i}`}
              aria-label={`Move shape ${i + 1} down`}
              disabled={i === shapes.length - 1}
              onClick={() => m().moveShape(s.id, 1)}
            >
              <DownIcon />
            </button>
            <button
              type="button"
              data-testid={`maker-dup-${i}`}
              aria-label={`Duplicate shape ${i + 1}`}
              disabled={shapes.length >= MAKER_MAX_SHAPES}
              onClick={() => m().duplicateShape(s.id)}
            >
              Copy
            </button>
            <button
              type="button"
              className="icon-button"
              data-testid={`maker-del-${i}`}
              aria-label={`Delete shape ${i + 1}`}
              onClick={() => m().deleteShape(s.id)}
            >
              <CloseIcon />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const atLeast1 = (mm: number) => Math.max(1, mm);

function Properties({ shape }: { shape: MakerShape }) {
  const update = (patch: Parameters<ReturnType<typeof useMaker.getState>['updateShape']>[1]) =>
    useMaker.getState().updateShape(shape.id, patch);
  const { position: p, rotation: r } = shape;
  return (
    <section aria-label="Shape properties" className="maker-props" data-testid="maker-props">
      <h3>
        {KIND_LABEL[shape.kind]} {shape.operation === 'subtract' ? '(subtract)' : ''}
      </h3>
      {shape.kind === 'box' && (
        <>
          <LengthField
            label="Width"
            testId="maker-w"
            value={shape.size.x}
            onCommit={(v) => update({ size: { ...shape.size, x: atLeast1(v) } })}
          />
          <LengthField
            label="Height"
            testId="maker-h"
            value={shape.size.y}
            onCommit={(v) => update({ size: { ...shape.size, y: atLeast1(v) } })}
          />
          <LengthField
            label="Depth"
            testId="maker-d"
            value={shape.size.z}
            onCommit={(v) => update({ size: { ...shape.size, z: atLeast1(v) } })}
          />
        </>
      )}
      {shape.kind !== 'box' && (
        <LengthField
          label="Radius"
          testId="maker-radius"
          value={shape.radius}
          onCommit={(v) => update({ radius: atLeast1(v) })}
        />
      )}
      {shape.kind === 'cylinder' && (
        <LengthField
          label="Height"
          testId="maker-h"
          value={shape.height}
          onCommit={(v) => update({ height: atLeast1(v) })}
        />
      )}
      <LengthField
        label="Position X"
        testId="maker-px"
        value={p.x}
        onCommit={(v) => update({ position: { ...p, x: v } })}
      />
      <LengthField
        label="Position Y (height)"
        testId="maker-py"
        value={p.y}
        onCommit={(v) => update({ position: { ...p, y: v } })}
      />
      <LengthField
        label="Position Z"
        testId="maker-pz"
        value={p.z}
        onCommit={(v) => update({ position: { ...p, z: v } })}
      />
      <NumberField
        label="Turn X"
        suffix="°"
        testId="maker-rx"
        value={r.x}
        onCommit={(v) => update({ rotation: { ...r, x: v } })}
      />
      <NumberField
        label="Turn Y"
        suffix="°"
        testId="maker-ry"
        value={r.y}
        onCommit={(v) => update({ rotation: { ...r, y: v } })}
      />
      <NumberField
        label="Turn Z"
        suffix="°"
        testId="maker-rz"
        value={r.z}
        onCommit={(v) => update({ rotation: { ...r, z: v } })}
      />
      <div className="field">
        <label htmlFor="maker-color">Colour</label>
        <input
          id="maker-color"
          type="color"
          data-testid="maker-color"
          value={shape.color}
          onChange={(e) =>
            useMaker.getState().updateShape(shape.id, { color: e.target.value }, 'color')
          }
        />
      </div>
    </section>
  );
}

function PropertiesPanel() {
  const shape = useMaker((s) => s.shapes.find((x) => x.id === s.selectedId));
  if (!shape) return <p className="hint maker-props">Select a shape to edit it.</p>;
  return <Properties key={shape.id} shape={shape} />;
}

function ResultLine() {
  const result = useMaker((s) => s.result);
  const n = useMaker((s) => s.shapes.length);
  let text = '';
  if (result.error) text = `Preview failed: ${result.error}`;
  else if (result.dims)
    text = `Result ${formatLength(result.dims.w)} wide, ${formatLength(result.dims.d)} deep, ${formatLength(result.dims.h)} high`;
  else if (n > 0) text = 'Nothing is left to show.';
  return (
    <p className="hint maker-result" data-testid="maker-result" role="status">
      {text}
    </p>
  );
}

function NameDialog({
  defaultName,
  busy,
  onCancel,
  onConfirm,
}: {
  defaultName: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (name: string) => void;
}) {
  const [name, setName] = useState(defaultName);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onConfirm(name.trim());
  };
  return (
    <form
      className="maker-name"
      role="dialog"
      aria-label="Name the library item"
      data-testid="maker-name-dialog"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <label htmlFor="maker-name">Name</label>
      <input
        id="maker-name"
        data-testid="maker-name"
        value={name}
        autoFocus
        onChange={(e) => setName(e.target.value)}
      />
      <button type="submit" data-testid="maker-save-confirm" disabled={busy || !name.trim()}>
        {busy ? 'Saving…' : 'Save'}
      </button>
      <button type="button" data-testid="maker-save-cancel" disabled={busy} onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

/** The 3D maker: build a shape from boxes, cylinders and spheres, then save it to the library. */
export default function MakerView() {
  const itemId = useAppView((s) => s.itemId);
  const ready = useMaker((s) => s.loaded);
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const itemName = useMaker((s) => s.itemName);

  useLayoutEffect(() => {
    const item = itemId ? useLibrary.getState().items.find((i) => i.id === itemId) : undefined;
    useMaker
      .getState()
      .load(
        structuredClone(item?.maker?.shapes ?? []),
        item?.maker ? item.id : null,
        item?.name ?? '',
      );
    return () => useMaker.getState().unload();
  }, [itemId]);
  useEffect(() => registerMakerKeys(makerKeyHandler), []);

  const save = async (name: string) => {
    setBusy(true);
    setStatus('');
    const res = await saveToLibrary(name);
    setBusy(false);
    if (!res.ok) {
      setNaming(false);
      setStatus(res.error);
      return;
    }
    useMaker.getState().markSaved();
    useUiStore.getState().setMessage(`Saved "${res.item.name}" to the library.`);
    useAppView.getState().closeMaker();
  };

  if (!ready) return null;
  return (
    <div className="maker" data-testid="maker-view">
      <Toolbar
        status={status}
        onSave={() => {
          setStatus('');
          if (useMaker.getState().shapes.length === 0) setStatus('Add a shape first.');
          else setNaming(true);
        }}
      />
      <div className="maker-body">
        <div className="maker-side panel">
          <ShapeList />
          <PropertiesPanel />
        </div>
        <div className="maker-canvas module-body">
          <MakerPreview />
          <ResultLine />
          {naming && (
            <NameDialog
              defaultName={itemName}
              busy={busy}
              onCancel={() => setNaming(false)}
              onConfirm={(n) => void save(n)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
