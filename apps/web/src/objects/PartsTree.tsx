import { memo } from 'react';
import { formatLength } from '@rp/units';
import type { Id } from '@rp/schema';
import { usePart } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { shapeExtent } from './partBox';

const PartRow = memo(function PartRow({ id, objectId }: { id: Id; objectId: Id }) {
  const part = usePart(id);
  const selected = useUiStore((s) => s.selection.partId === id);
  if (!part) return null;
  const e = shapeExtent(part.shape);
  return (
    <li>
      <button
        type="button"
        className={selected ? 'part-row part-row-selected' : 'part-row'}
        aria-pressed={selected}
        data-testid={`part-row-${part.name}`}
        data-part-id={id}
        onClick={() => useUiStore.getState().select('object', [objectId], id)}
      >
        <span className="part-name">{part.name}</span>
        <span className="part-size" data-testid={`part-size-${part.name}`}>
          {formatLength(e.x)} × {formatLength(e.z)} × {formatLength(e.y)}
        </span>
        <span className="part-pos" data-testid={`part-x-${part.name}`}>
          x {formatLength(part.position.x - e.x / 2)} to {formatLength(part.position.x + e.x / 2)}
        </span>
      </button>
    </li>
  );
});

/** Lists an object's parts; clicking one selects it. Reads and selects only, no reordering. */
export function PartsTree({ objectId, partIds }: { objectId: Id; partIds: readonly Id[] }) {
  return (
    <ul className="parts-tree" aria-label="Parts" data-testid="parts-tree">
      {partIds.map((id) => (
        <PartRow key={id} id={id} objectId={objectId} />
      ))}
    </ul>
  );
}
