import { memo } from 'react';
import type { AxisRule, Id, Part } from '@rp/schema';
import { LengthField, NumberField, TextField } from '../app/fields';
import { useProjectStore } from '../store/projectStore';
import { useObject, usePart } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import {
  deleteObjects,
  duplicateObjects,
  mirrorObject,
  resizeObject,
  rotateObjects,
  sizeOfObject,
  updateObject,
  updatePart,
} from './actions';
import { PartsTree } from './PartsTree';
import { shapeExtent, fitShape } from './partBox';
import { LibraryActions } from './library/LibraryPanel';

const AXES = ['x', 'y', 'z'] as const;

function RuleEditor({ part }: { part: Part }) {
  const set = (axis: (typeof AXES)[number], rule: AxisRule) =>
    updatePart(part.id, { resize: { ...part.resize, [axis]: rule } });
  return (
    <fieldset>
      <legend>Resize rules</legend>
      {AXES.map((axis) => (
        <div className="field" key={axis}>
          <label htmlFor={`rule-${axis}`}>{axis.toUpperCase()}</label>
          <select
            id={`rule-${axis}`}
            data-testid={`rule-mode-${axis}`}
            value={part.resize[axis].mode}
            onChange={(e) =>
              set(axis, { ...part.resize[axis], mode: e.target.value as AxisRule['mode'] })
            }
          >
            <option value="stretch">Stretch</option>
            <option value="fixed">Keep size</option>
          </select>
          <select
            aria-label={`${axis.toUpperCase()} anchor`}
            data-testid={`rule-anchor-${axis}`}
            value={part.resize[axis].anchor}
            onChange={(e) =>
              set(axis, { ...part.resize[axis], anchor: e.target.value as AxisRule['anchor'] })
            }
          >
            <option value="min">Min side</option>
            <option value="center">Centre</option>
            <option value="max">Max side</option>
          </select>
        </div>
      ))}
    </fieldset>
  );
}

const PartInspector = memo(function PartInspector({ id }: { id: Id }) {
  const part = usePart(id);
  if (!part) return null;
  const e = shapeExtent(part.shape);
  const resizePart = (axis: 'x' | 'y' | 'z', mm: number) =>
    updatePart(id, { shape: fitShape(part.shape, { ...e, [axis]: mm }) });
  return (
    <section aria-label="Part properties" data-testid="part-panel">
      <h4>Part: {part.name}</h4>
      <TextField label="Name" value={part.name} onCommit={(name) => updatePart(id, { name })} />
      <LengthField
        label="Width (x)"
        value={e.x}
        testId="part-w"
        onCommit={(mm) => resizePart('x', mm)}
      />
      <LengthField
        label="Depth (z)"
        value={e.z}
        testId="part-d"
        onCommit={(mm) => resizePart('z', mm)}
      />
      <LengthField
        label="Height (y)"
        value={e.y}
        testId="part-h"
        onCommit={(mm) => resizePart('y', mm)}
      />
      {AXES.map((axis) => (
        <LengthField
          key={axis}
          label={`Position ${axis}`}
          value={part.position[axis]}
          onCommit={(mm) => updatePart(id, { position: { ...part.position, [axis]: mm } })}
        />
      ))}
      <RuleEditor part={part} />
    </section>
  );
});

export const ObjectInspector = memo(function ObjectInspector({ id }: { id: Id }) {
  const obj = useObject(id);
  const size = useProjectStore((s) => {
    const sz = sizeOfObject(s.project, id);
    return `${sz.w},${sz.d},${sz.h}`;
  });
  const partId = useUiStore((s) => s.selection.partId);
  const step = useUiStore((s) => s.rotationStep);
  if (!obj) return null;
  const [w = 0, d = 0, h = 0] = size.split(',').map(Number);
  const isGroup = !!obj.childObjectIds;
  return (
    <section aria-label="Object properties" data-testid="object-panel">
      <h3>{isGroup ? 'Group' : 'Object'}</h3>
      <TextField
        label="Name"
        value={obj.name}
        testId="object-name"
        onCommit={(name) => updateObject(id, { name }, 'Rename object')}
      />
      {!isGroup && (
        <>
          <LengthField
            label="Width (W)"
            value={w}
            testId="object-w"
            disabled={obj.locked}
            onCommit={(mm) => resizeObject(id, { w: mm, d, h })}
          />
          <LengthField
            label="Depth (D)"
            value={d}
            testId="object-d"
            disabled={obj.locked}
            onCommit={(mm) => resizeObject(id, { w, d: mm, h })}
          />
          <LengthField
            label="Height (H)"
            value={h}
            testId="object-h"
            disabled={obj.locked}
            onCommit={(mm) => resizeObject(id, { w, d, h: mm })}
          />
        </>
      )}
      <LengthField
        label="Position x"
        value={obj.position.x}
        testId="object-x"
        onCommit={(mm) => updateObject(id, { position: { ...obj.position, x: mm } }, 'Move object')}
      />
      <LengthField
        label="Position z"
        value={obj.position.z}
        testId="object-z"
        onCommit={(mm) => updateObject(id, { position: { ...obj.position, z: mm } }, 'Move object')}
      />
      <NumberField
        label="Rotation"
        suffix="°"
        value={obj.rotation.y}
        testId="object-rotation"
        disabled={obj.locked}
        onCommit={(deg) => rotateObjects([id], deg - obj.rotation.y)}
      />
      <div className="row">
        <button type="button" data-testid="rotate-left" onClick={() => rotateObjects([id], -step)}>
          ↺ {step}°
        </button>
        <button type="button" data-testid="rotate-right" onClick={() => rotateObjects([id], step)}>
          ↻ {step}°
        </button>
      </div>
      {!isGroup && (
        <LengthField
          label="Clearance in front"
          value={obj.clearance?.front ?? 0}
          testId="object-clearance"
          onCommit={(mm) =>
            updateObject(
              id,
              mm > 0
                ? { clearance: { front: mm, back: 0, left: 0, right: 0 } }
                : { clearance: undefined },
              'Set clearance',
            )
          }
        />
      )}
      <label className="check">
        <input
          type="checkbox"
          data-testid="object-locked"
          checked={obj.locked}
          onChange={(e) =>
            updateObject(
              id,
              { locked: e.target.checked },
              e.target.checked ? 'Lock object' : 'Unlock object',
            )
          }
        />
        Locked
      </label>
      <label className="check">
        <input
          type="checkbox"
          data-testid="object-hidden"
          checked={obj.hidden}
          onChange={(e) =>
            updateObject(
              id,
              { hidden: e.target.checked },
              e.target.checked ? 'Hide object' : 'Show object',
            )
          }
        />
        Hidden
      </label>
      <label className="check">
        <input
          type="checkbox"
          data-testid="object-plan-export"
          checked={obj.includeInPlanExport}
          onChange={(e) =>
            updateObject(id, { includeInPlanExport: e.target.checked }, 'Plan export')
          }
        />
        Include in plan export
      </label>
      <div className="row">
        <button
          type="button"
          data-testid="mirror-object"
          onClick={() => mirrorObject(id)}
          disabled={isGroup}
        >
          Mirror
        </button>
        <button type="button" data-testid="duplicate-object" onClick={() => duplicateObjects([id])}>
          Duplicate
        </button>
        <button type="button" data-testid="delete-object" onClick={() => deleteObjects([id])}>
          Delete
        </button>
      </div>
      {!isGroup && (
        <>
          <h4>Parts</h4>
          <PartsTree objectId={id} partIds={obj.partIds} />
          {partId && <PartInspector id={partId} />}
          <LibraryActions objectId={id} />
        </>
      )}
    </section>
  );
});
