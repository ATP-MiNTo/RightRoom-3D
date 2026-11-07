import { formatArea, formatLength } from '@rp/units';
import type { Id } from '@rp/schema';
import { memo } from 'react';
import { renameRoom } from '../store/actions';
import { roomSize } from '../store/roomSize';
import { useRoom, useRoomDerived } from '../store/selectors';
import { TextField } from './fields';
import { HintGroup } from './InfoHint';

export const RoomPanel = memo(function RoomPanel({ id }: { id: Id }) {
  const room = useRoom(id);
  const derived = useRoomDerived(id);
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
