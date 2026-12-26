import { memo } from 'react';
import type { AxisRule, Id, Part } from '@rp/schema';
import { LengthField, NumberField, TextField } from '../app/fields';
import type { HintKey } from '../app/hints';
import { CheckWithHint, FieldLabel, hintIdFor, HintGroup } from '../app/InfoHint';
import { MaterialPicker } from '../app/MaterialPicker';
import { useProjectStore } from '../store/projectStore';
import { useObject, usePart } from '../store/selectors';
import {
  hasPaintableParts,
  objectMaterialOf,
  setObjectMaterial,
  setPartMaterial,
} from '../store/surfaceMaterials';
import { useUiStore } from '../store/uiStore';
import {
  deleteObjects,
  duplicateObjects,
  lowestPoint,
  mirrorObject,
  resizeObject,
  restOnFloor,
  rotateObjects,
  setElevation,
  setLArm,
  setLean,
  sizeOfObject,
  updateObject,
  updatePart,
} from './actions';
import { PartsTree } from './PartsTree';
import { shapeExtent, fitShape, lArms } from './partBox';
import { LibraryActions } from './library/LibraryPanel';

const AXES = ['x', 'y', 'z'] as const;

const POSITION_HINTS: Record<(typeof AXES)[number], HintKey> = {
  x: 'part-position-x',
  y: 'part-position-y',
  z: 'part-position-z',
};

const RESIZE_HINTS: Record<(typeof AXES)[number], HintKey> = {
  x: 'resize-x',
  y: 'resize-y',
  z: 'resize-z',
};

function RuleEditor({ part }: { part: Part }) {
  const set = (axis: (typeof AXES)[number], rule: AxisRule) =>
    updatePart(part.id, { resize: { ...part.resize, [axis]: rule } });
  return (
    <HintGroup title="Resize rules" hint="resize-rules" label="resize rules">
      {AXES.map((axis) => (
        <div className="field" key={axis}>
          <FieldLabel htmlFor={`rule-${axis}`} hint={RESIZE_HINTS[axis]}>
            {axis.toUpperCase()}
          </FieldLabel>
          <div className="field-pair">
            <select
              id={`rule-${axis}`}
              aria-describedby={hintIdFor(`rule-${axis}`)}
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
        </div>
      ))}
    </HintGroup>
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
        hint="part-width"
        value={e.x}
        testId="part-w"
        onCommit={(mm) => resizePart('x', mm)}
      />
      <LengthField
        label="Depth (z)"
        hint="part-depth"
        value={e.z}
        testId="part-d"
        onCommit={(mm) => resizePart('z', mm)}
      />
      <LengthField
        label="Height (y)"
        hint="part-height"
        value={e.y}
        testId="part-h"
        onCommit={(mm) => resizePart('y', mm)}
      />
      {part.shape.kind === 'lshape' && (
        <>
          <LengthField
            label="Vertical arm width"
            hint="part-l-vertical-arm"
            value={lArms(part.shape).vertical}
            testId="part-arm-vertical"
            onCommit={(mm) => setLArm(id, 'vertical', mm)}
          />
          <LengthField
            label="Horizontal arm depth"
            hint="part-l-horizontal-arm"
            value={lArms(part.shape).horizontal}
            testId="part-arm-horizontal"
            onCommit={(mm) => setLArm(id, 'horizontal', mm)}
          />
        </>
      )}
      {AXES.map((axis) => (
        <LengthField
          key={axis}
          label={`Position ${axis}`}
          hint={POSITION_HINTS[axis]}
          value={part.position[axis]}
          onCommit={(mm) => updatePart(id, { position: { ...part.position, [axis]: mm } })}
        />
      ))}
      <MaterialPicker
        id="part-material"
        label="Part material"
        value={part.materialId}
        disabled={part.shape.kind === 'mesh'}
        {...(part.shape.kind === 'mesh'
          ? { note: 'Imported models keep their own materials.' }
          : {})}
        onChange={(m) => setPartMaterial(id, m)}
      />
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
  // the lowest rotated point is below the floor (half a millimetre of rounding is allowed)
  const belowFloor = useProjectStore((s) => lowestPoint(s.project, id) < -0.5);
  const material = useProjectStore((s) => objectMaterialOf(s.project, [id]));
  const paintable = useProjectStore((s) => hasPaintableParts(s.project, [id]));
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
            hint="object-width"
            value={w}
            testId="object-w"
            disabled={obj.locked}
            onCommit={(mm) => resizeObject(id, { w: mm, d, h })}
          />
          <LengthField
            label="Depth (D)"
            hint="object-depth"
            value={d}
            testId="object-d"
            disabled={obj.locked}
            onCommit={(mm) => resizeObject(id, { w, d: mm, h })}
          />
          <LengthField
            label="Height (H)"
            hint="object-height"
            value={h}
            testId="object-h"
            disabled={obj.locked}
            onCommit={(mm) => resizeObject(id, { w, d, h: mm })}
          />
        </>
      )}
      <LengthField
        label="Position x"
        hint="object-x"
        value={obj.position.x}
        testId="object-x"
        onCommit={(mm) => updateObject(id, { position: { ...obj.position, x: mm } }, 'Move object')}
      />
      <LengthField
        label="Position z"
        hint="object-z"
        value={obj.position.z}
        testId="object-z"
        onCommit={(mm) => updateObject(id, { position: { ...obj.position, z: mm } }, 'Move object')}
      />
      <LengthField
        label="Elevation"
        hint="object-elevation"
        value={obj.position.y}
        testId="object-elevation"
        disabled={obj.locked}
        onCommit={(mm) => setElevation(id, mm)}
      />
      <NumberField
        label="Swivel"
        hint="object-swivel"
        suffix="°"
        value={obj.rotation.y}
        testId="object-swivel"
        disabled={obj.locked}
        onCommit={(deg) => rotateObjects([id], deg - obj.rotation.y)}
      />
      <div className="button-row">
        <button type="button" data-testid="rotate-left" onClick={() => rotateObjects([id], -step)}>
          ↺ {step}°
        </button>
        <button type="button" data-testid="rotate-right" onClick={() => rotateObjects([id], step)}>
          ↻ {step}°
        </button>
      </div>
      {!isGroup && (
        <>
          <NumberField
            label="Tilt"
            hint="object-tilt"
            suffix="°"
            value={obj.rotation.x}
            testId="object-tilt"
            disabled={obj.locked}
            onCommit={(deg) => setLean(id, 'x', deg)}
          />
          <NumberField
            label="Pivot"
            hint="object-pivot"
            suffix="°"
            value={obj.rotation.z}
            testId="object-pivot"
            disabled={obj.locked}
            onCommit={(deg) => setLean(id, 'z', deg)}
          />
          {belowFloor && (
            <p className="field-warning" role="status" data-testid="object-below-floor">
              Part of this object is below the floor
            </p>
          )}
          <div className="button-row">
            <button
              type="button"
              data-testid="rest-on-floor"
              disabled={obj.locked}
              onClick={() => restOnFloor(id)}
            >
              Rest on floor
            </button>
          </div>
        </>
      )}
      {!isGroup && (
        <LengthField
          label="Clearance in front"
          hint="object-clearance"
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
      <CheckWithHint hint="object-locked" label="locked" controlId="object-locked">
        <label className="check">
          <input
            type="checkbox"
            id="object-locked"
            aria-describedby={hintIdFor('object-locked')}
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
      </CheckWithHint>
      <CheckWithHint hint="object-hidden" label="hidden" controlId="object-hidden">
        <label className="check">
          <input
            type="checkbox"
            id="object-hidden"
            aria-describedby={hintIdFor('object-hidden')}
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
      </CheckWithHint>
      <CheckWithHint hint="object-plan-export" label="plan export" controlId="object-plan-export">
        <label className="check">
          <input
            type="checkbox"
            id="object-plan-export"
            aria-describedby={hintIdFor('object-plan-export')}
            data-testid="object-plan-export"
            checked={obj.includeInPlanExport}
            onChange={(e) =>
              updateObject(id, { includeInPlanExport: e.target.checked }, 'Plan export')
            }
          />
          Include in plan export
        </label>
      </CheckWithHint>
      <MaterialPicker
        id="object-material"
        label="Material"
        value={material}
        disabled={!paintable}
        {...(paintable ? {} : { note: 'Imported models keep their own materials.' })}
        onChange={(m) => setObjectMaterial([id], m)}
      />
      <div className="button-row">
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
        </>
      )}
      <LibraryActions objectId={id} />
    </section>
  );
});
