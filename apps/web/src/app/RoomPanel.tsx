import { formatArea, formatLength } from '@rp/units';
import type { Id } from '@rp/schema';
import { memo, useId, useMemo } from 'react';
import { renameRoom, setCeilingHeight, setRoomCeilingHeight } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { roomBaseHeight, sectionsInRoom } from '../store/roomCeilings';
import { roomSize } from '../store/roomSize';
import { useRoom, useRoomDerived } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import {
  floorMaterialOf,
  roomWallsMaterialOf,
  setFloorMaterial,
  setRoomWallsMaterial,
} from '../store/surfaceMaterials';
import { LengthField, TextField } from './fields';
import { MaterialPicker } from './MaterialPicker';
import { CheckWithHint, HintGroup, hintIdFor } from './InfoHint';
import { CompareControls, DesignSwitcher } from './VariantControls';

function CeilingSections({ roomId, inner }: { roomId: Id; inner: { x: number; y: number }[] }) {
  const ceilings = useProjectStore((s) => s.project.ceilings);
  const rows = useMemo(() => sectionsInRoom(ceilings, inner), [ceilings, inner]);
  return (
    <div className="room-sections" data-testid="room-sections">
      {rows.map((r, i) => {
        const shape = r.section.shape;
        const label = `Section ${i + 1}`;
        return (
          <div key={r.id} className="room-section" data-testid={`room-section-${i + 1}`}>
            <button
              type="button"
              data-testid={`room-section-select-${i + 1}`}
              onClick={() => useUiStore.getState().select('ceiling', [r.id])}
            >
              {label}
            </button>
            <span className="hint" data-testid={`room-section-size-${i + 1}`}>
              {formatLength(r.width)} x {formatLength(r.depth)}, {formatArea(r.area)}
            </span>
            {shape.kind === 'flat' ? (
              <LengthField
                label={`${label} height`}
                value={shape.height}
                testId={`room-section-height-${i + 1}`}
                onCommit={(mm) => setCeilingHeight(r.id, mm)}
              />
            ) : (
              <span className="hint">Sloped (not editable yet)</span>
            )}
          </div>
        );
      })}
      <button
        type="button"
        data-testid="room-draw-on-plan"
        onClick={() => {
          const ui = useUiStore.getState();
          ui.setTool('ceiling');
          ui.setCeilingScope(roomId);
        }}
      >
        Draw on plan
      </button>
    </div>
  );
}

/** Floor and all-walls material pickers for a room (the walls one sets every inner face). */
function RoomMaterials({ roomId }: { roomId: Id }) {
  const floor = useProjectStore((s) => floorMaterialOf(s.project, roomId));
  const walls = useProjectStore((s) => roomWallsMaterialOf(s.project, s.derived, roomId));
  return (
    <>
      <MaterialPicker
        id="floor-material"
        label="Floor material"
        value={floor}
        onChange={(m) => setFloorMaterial(roomId, m)}
      />
      <MaterialPicker
        id="room-walls-material"
        label="All walls of this room"
        value={walls}
        onChange={(m) => setRoomWallsMaterial(roomId, m)}
      />
    </>
  );
}

export const RoomPanel = memo(function RoomPanel({ id }: { id: Id }) {
  const room = useRoom(id);
  const derived = useRoomDerived(id);
  const ceilings = useProjectStore((s) => s.project.ceilings);
  const open = useUiStore((s) => s.ceilingSectionsOpen[id] === true);
  const checkId = useId();
  if (!room) return null;
  const size = derived ? roomSize(derived.inner) : null;
  return (
    <section aria-label="Room properties" data-testid="room-panel">
      <h3>Room</h3>
      <TextField
        label="Room name"
        hint="room-name"
        value={room.name}
        testId="room-name"
        onCommit={(name) => renameRoom(id, name)}
      />
      <DesignSwitcher roomId={id} />
      <RoomMaterials roomId={id} />
      {derived && (
        <>
          <LengthField
            label="Ceiling height"
            hint="room-ceiling-height"
            value={roomBaseHeight(ceilings, derived.inner)}
            testId="room-ceiling-height"
            onCommit={(mm) => setRoomCeilingHeight(id, mm)}
          />
          <CheckWithHint hint="room-ceiling-sections" label="ceiling sections" controlId={checkId}>
            <label className="check">
              <input
                type="checkbox"
                id={checkId}
                data-testid="room-ceiling-sections"
                aria-describedby={hintIdFor(checkId)}
                checked={open}
                onChange={(e) => useUiStore.getState().setCeilingSectionsOpen(id, e.target.checked)}
              />
              Ceiling sections
            </label>
          </CheckWithHint>
          {open && <CeilingSections roomId={id} inner={derived.inner} />}
        </>
      )}
      <CompareControls roomId={id} />
      {size && (
        <HintGroup title="Room size" hint="room-size">
          <p className="hint">From the walls</p>
          <div className="field">
            <span>Width</span>
            <output data-testid="room-width">{formatLength(size.width)}</output>
          </div>
          <div className="field">
            <span>Depth</span>
            <output data-testid="room-depth">{formatLength(size.depth)}</output>
          </div>
          <div className="field">
            <span>Floor area</span>
            <output data-testid="room-area">{formatArea(size.area)}</output>
          </div>
        </HintGroup>
      )}
    </section>
  );
});
