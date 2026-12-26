import { memo } from 'react';
import {
  MAX_BEAM_ANGLE,
  MAX_KELVIN,
  MAX_STRIP_LENGTH,
  MAX_TILT,
  MIN_BEAM_ANGLE,
  MIN_KELVIN,
  MIN_STRIP_LENGTH,
  hasBeamAngle,
  hasTilt,
  lightBeamAngle,
  lightLength,
  lightTilt,
  type Id,
  type LightPreset,
} from '@rp/schema';
import {
  deleteLights,
  setLightBeamAngle,
  setLightKelvin,
  setLightLength,
  setLightLumens,
  setLightOn,
  setLightPosition,
  setLightPreset,
  setLightTilt,
  setLightYaw,
  snapLightToCeiling,
} from '../lights/actions';
import { LIGHT_KIND_LABEL, LIGHT_PRESET_LIST } from '../lights/kinds';
import {
  LUMENS_SLIDER_STEPS,
  lampLuxBelow,
  lumensFromSlider,
  sliderFromLumens,
} from '../lights/lampLight';
import { useDragStore, type LightLive } from '../store/dragStore';
import { useLight } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { LengthField, NumberField, SelectField, SliderField } from './fields';
import { CheckWithHint, FieldLabel, hintIdFor } from './InfoHint';

/** Lux to show: a decimal under 10, whole numbers above. */
const formatLux = (lux: number): string => (lux < 10 ? lux.toFixed(1) : String(Math.round(lux)));

const preview = (id: Id, live: LightLive | null) => useDragStore.getState().setLightLive(id, live);

/** The properties of one selected lamp. Edits commit through the lamp actions; sliders preview first. */
export const LightPanel = memo(function LightPanel({ id }: { id: Id }) {
  const l = useLight(id);
  if (!l) return null;
  return (
    <section aria-label="Lamp properties" data-testid="light-panel" className="light-panel">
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
        label="Brightness (lm)"
        hint="light-lumens"
        testId="light-brightness"
        min={0}
        max={LUMENS_SLIDER_STEPS}
        step={1}
        value={sliderFromLumens(l.lumens)}
        format={(v) => `${lumensFromSlider(v)} lm`}
        onPreview={(v) => preview(id, { lumens: lumensFromSlider(v) })}
        onEnd={() => preview(id, null)}
        onCommit={(v) => setLightLumens(id, lumensFromSlider(v))}
      />
      <NumberField
        label="Lumens"
        testId="light-lumens"
        suffix="lm"
        value={l.lumens}
        onCommit={(n) => setLightLumens(id, n)}
      />
      <p className="hint" data-testid="light-lux">
        About {formatLux(lampLuxBelow(l))} lux at the floor below it. For scale: a 40 W bulb gives
        about 450 lm, a 60 W bulb 800 lm and a 100 W bulb 1600 lm.
      </p>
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
      {hasTilt(l.kind) && (
        <NumberField
          label={`Tilt (0 to ${MAX_TILT})`}
          hint="light-tilt"
          testId="light-tilt"
          suffix="°"
          value={lightTilt(l)}
          onCommit={(n) => setLightTilt(id, n)}
        />
      )}
      <NumberField
        label={l.kind === 'spot' ? 'Direction' : 'Rotation'}
        hint={l.kind === 'spot' ? 'light-direction' : 'light-yaw'}
        testId="light-yaw"
        suffix="°"
        value={l.yaw ?? 0}
        onCommit={(n) => setLightYaw(id, n)}
      />
      {l.kind === 'strip' && (
        <LengthField
          label={`Length (${MIN_STRIP_LENGTH} mm to ${MAX_STRIP_LENGTH / 1000} m)`}
          hint="light-length"
          testId="light-length"
          value={lightLength(l)}
          onCommit={(mm) => setLightLength(id, mm)}
        />
      )}
      <LengthField
        label="X"
        hint="light-x"
        testId="light-x"
        value={l.position.x}
        onCommit={(mm) => setLightPosition(id, { x: mm })}
      />
      <LengthField
        label="Y (plan)"
        hint="light-z"
        testId="light-z"
        value={l.position.z}
        onCommit={(mm) => setLightPosition(id, { z: mm })}
      />
      <LengthField
        label="Height"
        hint="light-height"
        testId="light-height"
        value={l.position.y}
        onCommit={(mm) => setLightPosition(id, { y: mm })}
      />
      <div className="button-row">
        {l.kind !== 'wall' && (
          <button
            type="button"
            data-testid="light-snap-ceiling"
            onClick={() => snapLightToCeiling(id)}
          >
            Snap to ceiling
          </button>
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
      </div>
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
