import { memo } from 'react';
import {
  MAX_BEAM_ANGLE,
  MAX_KELVIN,
  MIN_BEAM_ANGLE,
  MIN_KELVIN,
  hasBeamAngle,
  lightBeamAngle,
  type Id,
  type LightPreset,
} from '@rp/schema';
import {
  deleteLights,
  setLightBeamAngle,
  setLightBrightness,
  setLightKelvin,
  setLightOn,
  setLightPreset,
  setLightYaw,
} from '../lights/actions';
import { LIGHT_KIND_LABEL, LIGHT_PRESET_LIST, usesYaw } from '../lights/kinds';
import { useDragStore, type LightLive } from '../store/dragStore';
import { useLight } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { NumberField, SelectField, SliderField } from './fields';
import { CheckWithHint, FieldLabel, hintIdFor } from './InfoHint';

const preview = (id: Id, live: LightLive | null) => useDragStore.getState().setLightLive(id, live);

/** The properties of one selected lamp. Edits commit through the lamp actions; sliders preview first. */
export const LightPanel = memo(function LightPanel({ id }: { id: Id }) {
  const l = useLight(id);
  if (!l) return null;
  return (
    <section aria-label="Lamp properties" data-testid="light-panel">
      <h3>Lamp</h3>
      <div className="field">
        <FieldLabel htmlFor="light-kind" hint="light-kind">
          Type
        </FieldLabel>
        <span id="light-kind" data-testid="light-kind" aria-describedby={hintIdFor('light-kind')}>
          {LIGHT_KIND_LABEL[l.kind]}
        </span>
      </div>
      <CheckWithHint hint="light-on" label="power" controlId="light-on">
        <label className="check">
          <input
            type="checkbox"
            id="light-on"
            aria-describedby={hintIdFor('light-on')}
            data-testid="light-on"
            checked={l.on}
            onChange={(e) => setLightOn(id, e.target.checked)}
          />
          On
        </label>
      </CheckWithHint>
      <SelectField
        id="light-preset"
        label="Colour"
        hint="light-preset"
        value={l.preset}
        options={LIGHT_PRESET_LIST}
        onChange={(v) => setLightPreset(id, v as LightPreset)}
      />
      <SliderField
        label="Temperature"
        hint="light-kelvin"
        testId="light-kelvin"
        min={MIN_KELVIN}
        max={MAX_KELVIN}
        step={100}
        value={l.kelvin}
        format={(v) => `${v} K`}
        onPreview={(v) => preview(id, { kelvin: v })}
        onEnd={() => preview(id, null)}
        onCommit={(v) => setLightKelvin(id, v)}
      />
      <SliderField
        label="Brightness"
        hint="light-brightness"
        testId="light-brightness"
        min={0}
        max={100}
        step={1}
        value={Math.round(l.brightness * 100)}
        format={(v) => `${v}%`}
        onPreview={(v) => preview(id, { brightness: v / 100 })}
        onEnd={() => preview(id, null)}
        onCommit={(v) => setLightBrightness(id, v / 100)}
      />
      {hasBeamAngle(l.kind) && (
        <SliderField
          label="Beam angle"
          hint="light-beam"
          testId="light-beam"
          min={MIN_BEAM_ANGLE}
          max={MAX_BEAM_ANGLE}
          step={1}
          value={lightBeamAngle(l)}
          format={(v) => `${v}°`}
          onPreview={(v) => preview(id, { beamAngle: v })}
          onEnd={() => preview(id, null)}
          onCommit={(v) => setLightBeamAngle(id, v)}
        />
      )}
      {usesYaw(l.kind) && (
        <NumberField
          label="Swivel"
          hint="light-yaw"
          testId="light-yaw"
          suffix="°"
          value={l.yaw ?? 0}
          onCommit={(n) => setLightYaw(id, n)}
        />
      )}
      <button
        type="button"
        className="danger-button"
        data-testid="light-delete"
        onClick={() => {
          if (deleteLights([id])) useUiStore.getState().clearSelection();
        }}
      >
        Delete
      </button>
    </section>
  );
});

/** Several lamps selected: the count and a delete button. */
export function LightsPanel({ ids }: { ids: readonly Id[] }) {
  return (
    <section aria-label="Lamp properties" data-testid="lights-panel">
      <p>{ids.length} lamps selected</p>
      <button
        type="button"
        className="danger-button"
        data-testid="light-delete"
        onClick={() => {
          if (deleteLights(ids)) useUiStore.getState().clearSelection();
        }}
      >
        Delete
      </button>
    </section>
  );
}
