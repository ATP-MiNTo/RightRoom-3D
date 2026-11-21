import type { Id } from '@rp/schema';
import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useProjectStore } from '../store/projectStore';
import { useRoom, useRoomIds } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import {
  addVariant,
  compareAllRooms,
  deleteVariant,
  duplicateVariant,
  renameVariant,
  setActiveVariant,
} from '../store/variants';
import { SelectField, TextField } from './fields';
import { FieldLabel, hintIdFor } from './InfoHint';

/** `[id, name]` of every design of a room, in order; shallow-compared, so names re-render it. */
function useDesigns(roomId: Id): [Id, string][] {
  const ids = useProjectStore(useShallow((s) => s.project.rooms[roomId]?.variantIds ?? NONE));
  const names = useProjectStore(
    useShallow((s) => ids.map((v) => s.project.variants[v]?.name ?? '')),
  );
  return ids.map((v, i) => [v, names[i]!]);
}
const NONE: Id[] = [];

/**
 * The room's design switcher: the active design, Add (an empty design), Duplicate (a copy of the
 * active one with its objects, lamps and materials), Delete (never the last) and the name.
 * Every action is one undoable commit.
 */
export const DesignSwitcher = memo(function DesignSwitcher({ roomId }: { roomId: Id }) {
  const room = useRoom(roomId);
  const designs = useDesigns(roomId);
  if (!room) return null;
  const active = room.activeVariantId;
  const activeName = designs.find(([v]) => v === active)?.[1] ?? '';
  return (
    <div className="variant-controls" data-testid="variant-controls">
      <SelectField
        id="variant-select"
        label="Design"
        hint="room-design"
        value={active}
        options={designs}
        onChange={(v) => setActiveVariant(roomId, v)}
      />
      <div className="button-row">
        <button type="button" data-testid="variant-add" onClick={() => addVariant(roomId)}>
          Add
        </button>
        <button
          type="button"
          data-testid="variant-duplicate"
          onClick={() => duplicateVariant(roomId, active)}
        >
          Duplicate
        </button>
        <button
          type="button"
          data-testid="variant-delete"
          disabled={designs.length <= 1}
          title={designs.length <= 1 ? 'A room keeps at least one design' : `Delete ${activeName}`}
          onClick={() => deleteVariant(roomId, active)}
        >
          Delete
        </button>
      </div>
      <TextField
        // a new design starts a new draft
        key={active}
        label="Design name"
        hint="room-design-name"
        value={activeName}
        testId="variant-name"
        onCommit={(name) => renameVariant(active, name)}
      />
    </div>
  );
});

/** The compare opacity slider, 0 to 100 percent. Session state only: no commit, no history. */
export function CompareOpacity({ id = 'compare-opacity' }: { id?: string }) {
  const opacity = useUiStore((s) => s.compareOpacity);
  return (
    <div className="field">
      <FieldLabel htmlFor={id} hint="room-compare-opacity">
        Compare opacity
      </FieldLabel>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={1}
        value={opacity}
        aria-describedby={hintIdFor(id)}
        aria-valuetext={`${opacity}%`}
        data-testid={id}
        onChange={(e) => useUiStore.getState().setCompareOpacity(Number(e.target.value))}
      />
      <output data-testid={`${id}-value`}>{opacity}%</output>
    </div>
  );
}

/**
 * Compare mode for a room: another of its designs drawn over the active one, see-through and not
 * selectable, in the plan and the 3D view, with the opacity slider. Off by default; nothing here
 * is saved. "Same in all rooms" compares the same-named design in every room that has one.
 */
export const CompareControls = memo(function CompareControls({ roomId }: { roomId: Id }) {
  const room = useRoom(roomId);
  const designs = useDesigns(roomId);
  const compared = useUiStore((s) => s.compare[roomId]);
  const any = useUiStore((s) => Object.keys(s.compare).length > 0);
  if (!room) return null;
  const others = designs.filter(([v]) => v !== room.activeVariantId);
  const value = compared && others.some(([v]) => v === compared) ? compared : '';
  const name = others.find(([v]) => v === value)?.[1];
  return (
    <div className="compare-controls" data-testid="compare-controls">
      <SelectField
        id="compare-with"
        label="Compare with"
        hint="room-compare"
        value={value}
        options={[['', 'Off'], ...others]}
        onChange={(v) => useUiStore.getState().setCompare(roomId, v || null)}
      />
      {value && <CompareOpacity />}
      {(name || any) && (
        <div className="button-row">
          {name && (
            <button
              type="button"
              data-testid="compare-all-rooms"
              onClick={() => compareAllRooms(name)}
            >
              Same in all rooms
            </button>
          )}
          {any && (
            <button
              type="button"
              data-testid="compare-off"
              onClick={() => useUiStore.getState().setCompareMap({})}
            >
              Stop comparing
            </button>
          )}
        </div>
      )}
    </div>
  );
});

/** One room's row in the phone sidebar: its active design and what it is compared with. */
const PhoneRoomDesigns = memo(function PhoneRoomDesigns({ roomId }: { roomId: Id }) {
  const room = useRoom(roomId);
  const designs = useDesigns(roomId);
  const compared = useUiStore((s) => s.compare[roomId]);
  if (!room) return null;
  const others = designs.filter(([v]) => v !== room.activeVariantId);
  const value = compared && others.some(([v]) => v === compared) ? compared : '';
  const selectId = `phone-design-${roomId}`;
  const compareId = `phone-compare-${roomId}`;
  return (
    <div className="phone-room-designs" data-testid={`phone-room-${roomId}`}>
      <div className="field">
        <label htmlFor={selectId}>{room.name}</label>
        <select
          id={selectId}
          data-testid={selectId}
          value={room.activeVariantId}
          onChange={(e) => setActiveVariant(roomId, e.target.value)}
        >
          {designs.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      </div>
      {others.length > 0 && (
        <div className="field">
          <label htmlFor={compareId}>Compare with</label>
          <select
            id={compareId}
            data-testid={compareId}
            value={value}
            onChange={(e) => useUiStore.getState().setCompare(roomId, e.target.value || null)}
          >
            <option value="">Off</option>
            {others.map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
});

/**
 * The phone's design switcher: for each room, its active design and the design it is compared
 * with, then the compare opacity while any room compares. Switching a design is a commit, like on
 * the desktop; adding, duplicating, renaming and deleting designs stay on the desktop.
 */
export function PhoneDesigns() {
  const roomIds = useRoomIds();
  const any = useUiStore((s) => Object.keys(s.compare).length > 0);
  if (roomIds.length === 0) return null;
  return (
    <section className="phone-designs" aria-label="Designs" data-testid="phone-designs">
      <span className="phone-drawer-label">Designs</span>
      {roomIds.map((id) => (
        <PhoneRoomDesigns key={id} roomId={id} />
      ))}
      {any && <CompareOpacity id="phone-compare-opacity" />}
    </section>
  );
}
