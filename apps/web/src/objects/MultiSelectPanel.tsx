import type { Id } from '@rp/schema';
import { HintGroup } from '../app/InfoHint';
import { MaterialPicker } from '../app/MaterialPicker';
import { useProjectStore } from '../store/projectStore';
import { objectMaterialOf, setObjectMaterial } from '../store/surfaceMaterials';
import { useUiStore } from '../store/uiStore';
import {
  alignObjects,
  deleteObjects,
  duplicateObjects,
  groupObjects,
  rotateObjects,
  ungroupObjects,
} from './actions';

/** Actions on several selected objects: they move, rotate, duplicate, align and delete as one. */
export function MultiSelectPanel({ ids }: { ids: readonly Id[] }) {
  const step = useUiStore((s) => s.rotationStep);
  const select = useUiStore((s) => s.select);
  const material = useProjectStore((s) => objectMaterialOf(s.project, ids));
  return (
    <section aria-label="Multiple objects" data-testid="multi-panel">
      <h3>{ids.length} objects</h3>
      <div className="button-row">
        <button
          type="button"
          data-testid="group-objects"
          onClick={() => {
            const g = groupObjects(ids);
            if (g) select('object', [g]);
          }}
        >
          Group
        </button>
        <button type="button" onClick={() => ungroupObjects(ids)}>
          Ungroup
        </button>
      </div>
      <div className="button-row">
        <button type="button" onClick={() => rotateObjects(ids, -step)}>
          ↺ {step}°
        </button>
        <button type="button" onClick={() => rotateObjects(ids, step)}>
          ↻ {step}°
        </button>
        <button type="button" onClick={() => select('object', duplicateObjects(ids))}>
          Duplicate
        </button>
        <button type="button" onClick={() => deleteObjects(ids)}>
          Delete
        </button>
      </div>
      <MaterialPicker
        id="multi-material"
        label="Material"
        value={material}
        onChange={(m) => setObjectMaterial(ids, m)}
      />
      <HintGroup title="Align" hint="multi-align">
        {(['x', 'z'] as const).map((axis) => (
          <div className="button-row" key={axis}>
            {(['min', 'center', 'max'] as const).map((mode) => (
              <button
                type="button"
                key={mode}
                data-testid={`align-${axis}-${mode}`}
                onClick={() => alignObjects(ids, axis, mode)}
              >
                {axis.toUpperCase()} {mode}
              </button>
            ))}
          </div>
        ))}
      </HintGroup>
    </section>
  );
}
