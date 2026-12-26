import { formatLength } from '@rp/units';
import {
  hasHinge,
  hasLeaves,
  hasOpacity,
  hasPanels,
  MAX_OPACITY,
  MIN_OPACITY,
  OPACITY_STEP,
  hasSwing,
  openingActiveLeaf,
  openingFixedPanel,
  openingHinge,
  openingLeafSplit,
  openingOpacity,
  openingPanels,
  openingSwing,
  type GrowSide,
  type Id,
  type Opening,
  type OpeningKind,
} from '@rp/schema';
import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ObjectInspector } from '../objects/ObjectInspector';
import { MultiSelectPanel } from '../objects/MultiSelectPanel';
import {
  DEFAULT_CROWN,
  DEFAULT_SKIRTING,
  deleteOpening,
  deleteWalls,
  moveWall,
  previewDeleteWalls,
  roomsOfWall,
  setCeilingHeight,
  setOpeningGap,
  setWallGrow,
  setWallCentreLength,
  setWallInnerLength,
  setWallThickness,
  setTrimDimension,
  type TrimKind,
  setWallTrim,
  updateOpening,
} from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useCeiling, useOpening, useWall } from '../store/selectors';
import {
  faceHasRoom,
  faceMaterialOf,
  setCeilingMaterial,
  setFaceMaterial,
} from '../store/surfaceMaterials';
import { useUiStore } from '../store/uiStore';
import { gapsOf } from '../store/graph';
import { OPENING_KINDS } from '../store/openingKinds';
import { endLabels, faceLabels } from '../store/wallRooms';
import { askConfirm } from './ask';
import { LengthField, SelectField, SliderField } from './fields';
import type { HintKey } from './hints';
import { MaterialPicker } from './MaterialPicker';
import { MessageBanner } from './MessageBanner';
import { LightPanel, LightsPanel } from './LightPanel';
import { RoomPanel } from './RoomPanel';
import { CheckWithHint, FieldLabel, hintIdFor, HintGroup } from './InfoHint';

const FACE_HINTS: Record<'left' | 'right', HintKey> = {
  left: 'wall-face-left',
  right: 'wall-face-right',
};

/** Deletes the wall, asking first when a room with something in it would go too. */
function deleteWallAfterAsking(id: Id): void {
  const lost = previewDeleteWalls([id]);
  if (lost.length === 0) {
    deleteWalls([id]);
    return;
  }
  const names = lost
    .map((l) => `${l.name} (${l.objectCount} object${l.objectCount === 1 ? '' : 's'})`)
    .join(', ');
  void askConfirm(`Deleting this wall removes ${names} and everything in it. Continue?`).then(
    (ok) => {
      if (ok && useProjectStore.getState().project.walls[id]) deleteWalls([id]);
    },
  );
}

/** Height and depth of one trim that is switched on, edited per face. */
function TrimSizes({ wallId, side, kind }: { wallId: Id; side: 'left' | 'right'; kind: TrimKind }) {
  const trim = useProjectStore((s) => s.project.walls[wallId]?.faces[side][kind]);
  if (!trim) return null;
  return (
    <div className="trim-sizes">
      {(['height', 'depth'] as const).map((dimension) => (
        <LengthField
          key={dimension}
          label={dimension === 'height' ? 'Height' : 'Depth'}
          hint={dimension === 'height' ? 'wall-trim-height' : 'wall-trim-depth'}
          hintLabel={`${kind} ${dimension}`}
          hintSuffix={`${side}-${kind}`}
          value={trim[dimension]}
          testId={`trim-${side}-${kind}-${dimension}`}
          onCommit={(mm) => setTrimDimension(wallId, side, kind, dimension, mm)}
        />
      ))}
    </div>
  );
}

/** The material picker for one wall face; faces that look into no room cannot take one yet. */
function FaceMaterial({ wallId, side }: { wallId: Id; side: 'left' | 'right' }) {
  const hasRoom = useProjectStore((s) => faceHasRoom(s.derived, wallId, side));
  const value = useProjectStore((s) => faceMaterialOf(s.project, s.derived, wallId, side));
  return (
    <MaterialPicker
      id={`face-material-${side}`}
      label="Material"
      value={value}
      disabled={!hasRoom}
      {...(hasRoom ? {} : { note: 'A face outside every room cannot take a material yet.' })}
      onChange={(m) => setFaceMaterial(wallId, side, m)}
    />
  );
}

const WallPanel = memo(function WallPanel({ id }: { id: Id }) {
  const wall = useWall(id);
  const lengthMode = useUiStore((s) => s.lengthMode);
  const centreLength = useProjectStore((s) => {
    const w = s.project.walls[id];
    const a = w && s.project.nodes[w.startNodeId]?.pos;
    const b = w && s.project.nodes[w.endNodeId]?.pos;
    return a && b ? Math.round(Math.hypot(b.x - a.x, b.y - a.y)) : 0;
  });
  const { rooms, innerLengths, roomNames, leftLabel, rightLabel, autoLabel } = useProjectStore(
    useShallow((s) => {
      const roomIds = roomsOfWall(s.project, id);
      const labels = faceLabels(s.project, s.derived, id);
      let lengths = '';
      for (const r of roomIds) {
        const e = s.derived.rooms[r]?.edges.find((x) => x.wallId === id);
        const len = e ? Math.round(Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y)) : 0;
        lengths += `${lengths ? ',' : ''}${r}:${len}`;
      }
      return {
        rooms: roomIds.join(','),
        innerLengths: lengths,
        roomNames: roomIds.map((r) => s.project.rooms[r]?.name ?? '').join(','),
        leftLabel: labels.left,
        rightLabel: labels.right,
        autoLabel: labels.auto,
      };
    }),
  );
  if (!wall) return null;
  const roomIds = rooms ? rooms.split(',') : [];
  const lengths = Object.fromEntries(
    innerLengths
      .split(',')
      .filter(Boolean)
      .map((x) => x.split(':') as [string, string]),
  );
  const names = roomNames.split(',');
  const trim = (side: 'left' | 'right') => wall.faces[side];
  return (
    <section aria-label="Wall properties" data-testid="wall-panel">
      <h3>Wall</h3>
      {lengthMode === 'inner' && roomIds.length === 0 && (
        <p className="hint">This wall does not enclose a room yet.</p>
      )}
      {lengthMode === 'centre' && (
        <LengthField
          label="Length (centre line)"
          hint="wall-length-centre"
          hintLabel="length"
          value={centreLength}
          testId="wall-length-0"
          onCommit={(mm) => setWallCentreLength(id, mm)}
        />
      )}
      {lengthMode === 'inner' &&
        roomIds.map((r, i) => (
          <LengthField
            key={r}
            label={`Length in ${names[i]} (inner face)`}
            hint="wall-length"
            hintLabel="length"
            hintSuffix={String(i)}
            value={Number(lengths[r])}
            testId={`wall-length-${i}`}
            onCommit={(mm) => setWallInnerLength(id, r, mm)}
          />
        ))}
      <LengthField
        label="Thickness"
        hint="wall-thickness"
        value={wall.thickness}
        testId="wall-thickness"
        onCommit={(mm) => setWallThickness(id, mm)}
      />
      <div className="field">
        <label htmlFor="wall-grow">Grow</label>
        <select
          id="wall-grow"
          data-testid="wall-grow"
          value={wall.grow ?? 'auto'}
          onChange={(e) =>
            setWallGrow(id, e.target.value === 'auto' ? null : (e.target.value as GrowSide))
          }
        >
          <option value="auto">{`Automatic (${autoLabel})`}</option>
          <option value="both">Both sides</option>
          <option value="left">{leftLabel}</option>
          <option value="right">{rightLabel}</option>
        </select>
      </div>
      <LengthField
        label="Move sideways by"
        hint="wall-offset"
        value={0}
        clearOnCommit
        testId="wall-offset"
        onCommit={(mm) => moveWall(id, mm)}
      />
      {(['left', 'right'] as const).map((side) => (
        <HintGroup
          key={side}
          title={side === 'left' ? leftLabel : rightLabel}
          hint={FACE_HINTS[side]}
          suffix={side}
        >
          <CheckWithHint
            hint="wall-skirting"
            label="skirting"
            controlId={`skirting-${side}`}
            hintSuffix={side}
          >
            <label className="check">
              <input
                type="checkbox"
                id={`skirting-${side}`}
                aria-describedby={hintIdFor(`skirting-${side}`)}
                data-testid={`skirting-${side}`}
                checked={!!trim(side).skirting}
                onChange={(e) =>
                  setWallTrim(id, side, 'skirting', e.target.checked ? DEFAULT_SKIRTING : null)
                }
              />
              Skirting ({formatLength(trim(side).skirting?.height ?? DEFAULT_SKIRTING.height)})
            </label>
          </CheckWithHint>
          {trim(side).skirting && <TrimSizes wallId={id} side={side} kind="skirting" />}
          <CheckWithHint
            hint="wall-crown"
            label="crown moulding"
            controlId={`crown-${side}`}
            hintSuffix={side}
          >
            <label className="check">
              <input
                type="checkbox"
                id={`crown-${side}`}
                aria-describedby={hintIdFor(`crown-${side}`)}
                data-testid={`crown-${side}`}
                checked={!!trim(side).crown}
                onChange={(e) =>
                  setWallTrim(id, side, 'crown', e.target.checked ? DEFAULT_CROWN : null)
                }
              />
              Crown moulding ({formatLength(trim(side).crown?.height ?? DEFAULT_CROWN.height)})
            </label>
          </CheckWithHint>
          {trim(side).crown && <TrimSizes wallId={id} side={side} kind="crown" />}
          <FaceMaterial wallId={id} side={side} />
        </HintGroup>
      ))}
      <div className="button-row">
        <button type="button" data-testid="delete-wall" onClick={() => deleteWallAfterAsking(id)}>
          Delete wall
        </button>
      </div>
    </section>
  );
});

/** Leaf split choices: 50 to 80 percent, plus the stored value if it is off the 5 step grid. */
function splitOptions(current: number): [string, string][] {
  const values = [50, 55, 60, 65, 70, 75, 80];
  if (!values.includes(current)) values.push(current);
  return values.sort((x, y) => x - y).map((v) => [String(v), `${v}%`]);
}

const OpeningPanel = memo(function OpeningPanel({ id }: { id: Id }) {
  const o = useOpening(id);
  const wallId = o?.wallId ?? '';
  // the same names the wall's face groups and Grow picker use
  const leftLabel = useProjectStore((s) => faceLabels(s.project, s.derived, wallId).left);
  const rightLabel = useProjectStore((s) => faceLabels(s.project, s.derived, wallId).right);
  const gaps = useProjectStore(
    useShallow((s) => {
      const op = s.project.openings[id];
      return op ? gapsOf(s.project, op.wallId, op.offset, op.width) : null;
    }),
  );
  const ends = useProjectStore(
    useShallow((s) => (wallId && s.project.walls[wallId] ? endLabels(s.project, wallId) : null)),
  );
  if (!o) return null;
  const set = (patch: Partial<Opening>) => updateOpening(id, patch);
  return (
    <section aria-label="Opening properties" data-testid="opening-panel">
      <h3>Door or window</h3>
      <div className="field">
        <FieldLabel htmlFor="opening-kind" hint="opening-type">
          Type
        </FieldLabel>
        <select
          id="opening-kind"
          aria-describedby={hintIdFor('opening-kind')}
          data-testid="opening-kind"
          value={o.kind}
          onChange={(e) => set({ kind: e.target.value as OpeningKind })}
        >
          {OPENING_KINDS.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <LengthField
        label="Width"
        hint="opening-width"
        value={o.width}
        testId="opening-width"
        onCommit={(mm) => set({ width: mm })}
      />
      <LengthField
        label="Height"
        hint="opening-height"
        value={o.height}
        testId="opening-height"
        onCommit={(mm) => set({ height: mm })}
      />
      <LengthField
        label="Sill height"
        hint="opening-sill"
        value={o.sill}
        testId="opening-sill"
        onCommit={(mm) => set({ sill: mm })}
      />
      {gaps && ends && (
        <>
          <LengthField
            label={`${ends.start} gap`}
            hint="opening-gap-start"
            value={gaps.leftGap}
            testId="opening-gap-start"
            onCommit={(mm) => setOpeningGap(id, 'start', mm)}
          />
          <LengthField
            label={`${ends.end} gap`}
            hint="opening-gap-end"
            value={gaps.rightGap}
            testId="opening-gap-end"
            onCommit={(mm) => setOpeningGap(id, 'end', mm)}
          />
        </>
      )}
      <LengthField
        label="Frame width"
        hint="opening-frame-width"
        value={o.frame.width}
        onCommit={(mm) => set({ frame: { ...o.frame, width: mm } })}
      />
      <LengthField
        label="Frame depth"
        hint="opening-frame-depth"
        value={o.frame.depth}
        onCommit={(mm) => set({ frame: { ...o.frame, depth: mm } })}
      />
      {hasSwing(o.kind) && (
        <SelectField
          id="opening-swing"
          label="Opens"
          hint="opening-opens"
          value={openingSwing(o)}
          options={[
            ['in', `Towards ${leftLabel}`],
            ['out', `Towards ${rightLabel}`],
          ]}
          onChange={(v) => set({ swing: v as 'in' | 'out' })}
        />
      )}
      {hasHinge(o.kind) && (
        <SelectField
          id="opening-hinge"
          label="Hinge"
          hint="opening-hinge"
          value={openingHinge(o)}
          options={[
            ['left', 'Left'],
            ['right', 'Right'],
          ]}
          onChange={(v) => set({ hinge: v as 'left' | 'right' })}
        />
      )}
      {hasLeaves(o.kind) && (
        <>
          <SelectField
            id="opening-active-leaf"
            label="Active leaf"
            hint="opening-active-leaf"
            value={openingActiveLeaf(o)}
            options={[
              ['left', 'Left'],
              ['right', 'Right'],
            ]}
            onChange={(v) => set({ activeLeaf: v as 'left' | 'right' })}
          />
          <SelectField
            id="opening-leaf-split"
            label="Leaf split"
            hint="opening-leaf-split"
            value={String(openingLeafSplit(o))}
            options={splitOptions(openingLeafSplit(o))}
            onChange={(v) => set({ leafSplit: Number(v) })}
          />
        </>
      )}
      {hasPanels(o.kind) && (
        <>
          <SelectField
            id="opening-panels"
            label="Panels"
            hint="opening-panels"
            value={String(openingPanels(o))}
            options={[
              ['2', '2'],
              ['3', '3'],
              ['4', '4'],
            ]}
            onChange={(v) => set({ panels: Number(v) as 2 | 3 | 4 })}
          />
          <SelectField
            id="opening-fixed-panel"
            label="Fixed panel"
            hint="opening-fixed-panel"
            value={openingFixedPanel(o)}
            options={[
              ['none', 'None'],
              ['left', 'Left'],
              ['right', 'Right'],
            ]}
            onChange={(v) => set({ fixedPanel: v as 'left' | 'right' | 'none' })}
          />
        </>
      )}
      {hasOpacity(o.kind) && (
        <SliderField
          label="Opacity"
          hint="opening-opacity"
          testId="opening-opacity"
          min={MIN_OPACITY}
          max={MAX_OPACITY}
          step={OPACITY_STEP}
          value={openingOpacity(o)}
          format={(v) => `${v}%`}
          onCommit={(v) => set({ opacity: v })}
        />
      )}
      <div className="button-row">
        <button
          type="button"
          className="danger-button"
          data-testid="opening-delete"
          onClick={() => deleteOpening(id)}
        >
          Delete
        </button>
      </div>
    </section>
  );
});

const CeilingPanel = memo(function CeilingPanel({ id }: { id: Id }) {
  const c = useCeiling(id);
  if (!c) return null;
  const height = c.shape.kind === 'flat' ? c.shape.height : 0;
  return (
    <section aria-label="Ceiling section" data-testid="ceiling-panel">
      <h3>Ceiling section</h3>
      <LengthField
        label="Height"
        hint="ceiling-height"
        value={height}
        testId="ceiling-height"
        onCommit={(mm) => setCeilingHeight(id, mm)}
      />
      <MaterialPicker
        id="ceiling-material"
        label="Material"
        value={c.materialId}
        onChange={(m) => setCeilingMaterial([id], m)}
      />
    </section>
  );
});

export function PropertiesPanel() {
  const selection = useUiStore((s) => s.selection);
  const first = selection.ids[0];
  return (
    <aside className="properties" aria-label="Properties" data-testid="properties">
      <MessageBanner />
      {selection.kind === 'none' && (
        <p className="hint">
          Select a room, wall, opening, ceiling section, object or lamp to edit it.
        </p>
      )}
      {selection.kind === 'wall' && first && selection.ids.length === 1 && <WallPanel id={first} />}
      {selection.kind === 'wall' && selection.ids.length > 1 && (
        <p>{selection.ids.length} walls selected</p>
      )}
      {selection.kind === 'opening' && first && <OpeningPanel id={first} />}
      {selection.kind === 'ceiling' && first && <CeilingPanel id={first} />}
      {selection.kind === 'room' && first && <RoomPanel id={first} />}
      {selection.kind === 'object' && selection.ids.length === 1 && first && (
        <ObjectInspector id={first} />
      )}
      {selection.kind === 'object' && selection.ids.length > 1 && (
        <MultiSelectPanel ids={selection.ids} />
      )}
      {selection.kind === 'light' && selection.ids.length === 1 && first && (
        <LightPanel id={first} />
      )}
      {selection.kind === 'light' && selection.ids.length > 1 && (
        <LightsPanel ids={selection.ids} />
      )}
    </aside>
  );
}
