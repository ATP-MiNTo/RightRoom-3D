import type { Id } from '@rp/schema';
import { useMemo } from 'react';
import { useSwatchBackground } from '../materials/thumbnails';
import { selectMaterialIds, useMaterial, useMaterials } from '../store/materialStore';
import { MIXED_MATERIAL } from '../store/surfaceMaterials';
import { useUiStore } from '../store/uiStore';

export interface MaterialPickerProps {
  /** Element id of the select; the swatch and the link derive their test ids from it. */
  id: string;
  label: string;
  /** The applied material id, `undefined` for none, or `MIXED_MATERIAL` when parts differ. */
  value: Id | undefined;
  /** Called with the chosen library material id, or null for "None / default". */
  onChange: (materialId: Id | null) => void;
  disabled?: boolean;
  /** Explains why the picker is disabled. */
  note?: string;
}

/**
 * Chooses a library material for a surface: a select of materials by name with a swatch of the
 * current one, a "None / default" option and a link that opens the Materials dialog. It only
 * reports the choice; the caller commits it.
 */
export function MaterialPicker({
  id,
  label,
  value,
  onChange,
  disabled,
  note,
}: MaterialPickerProps) {
  const items = useMaterials((s) => s.items);
  const ids = useMemo(() => selectMaterialIds(items), [items]);
  const mixed = value === MIXED_MATERIAL;
  const material = useMaterial(mixed ? undefined : value);
  // an applied id that is no longer in the library: shown, and drawn in the default colour
  const missing = value !== undefined && !mixed && !material;
  const swatch = useSwatchBackground(material);
  return (
    <div className="field material-picker">
      <label htmlFor={id}>{label}</label>
      <div className="material-picker-control">
        <span
          className={swatch ? 'swatch' : 'swatch swatch-none'}
          style={swatch ? { background: swatch } : undefined}
          aria-hidden="true"
          data-testid={`${id}-swatch`}
        />
        <select
          id={id}
          data-testid={id}
          value={value ?? ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        >
          <option value="">None / default</option>
          {mixed && (
            <option value={MIXED_MATERIAL} disabled>
              Mixed
            </option>
          )}
          {missing && <option value={value}>Deleted material (default colour)</option>}
          {ids.map((mid) => (
            <option key={mid} value={mid}>
              {items[mid]!.name}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        className="link-button"
        data-testid={`${id}-manage`}
        onClick={() => useUiStore.getState().setMaterialsOpen(true)}
      >
        Manage materials
      </button>
      {note && <p className="hint material-picker-note">{note}</p>}
    </div>
  );
}
