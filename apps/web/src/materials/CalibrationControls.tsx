import type { CalibrationSettings } from '@rp/schema';
import type { ReactNode } from 'react';
import type { PhotoMode } from './PhotoView';
import { MAX_SIZE_MM, MIN_SIZE_MM, sizeMm, type Draft, type Tiling } from './calibrationDraft';

function Slider({
  label,
  id,
  value,
  min,
  max,
  step,
  disabled,
  left,
  right,
  onChange,
}: {
  label: string;
  id: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  left?: string;
  right?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="cal-slider">
      <span>{label}</span>
      <span className="cal-slider-end">{left}</span>
      <input
        type="range"
        aria-label={label}
        data-testid={id}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="cal-slider-end">{right}</span>
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="cal-section">
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}

export interface CalibrationControlsProps {
  draft: Draft;
  mode: PhotoMode;
  /** True while a drawn line with a valid length decides the size. */
  lineActive: boolean;
  /** False until the photo is decoded: the line tools need its pixel size, so they stay off. */
  photoReady: boolean;
  onMode: (mode: PhotoMode) => void;
  onSettings: (patch: Partial<CalibrationSettings>) => void;
  onDraft: (patch: Partial<Draft>) => void;
  onWidth: (text: string) => void;
  onHeight: (text: string) => void;
  onLineLength: (text: string) => void;
  onRemoveLine: () => void;
  onResetCorners: () => void;
  onClearPick: () => void;
}

/** The popup's controls, one section per row of the PRD table. */
export function CalibrationControls(p: CalibrationControlsProps) {
  const { draft, mode } = p;
  const s = draft.settings;
  const widthOk = sizeMm(draft.width) !== null;
  const heightOk = sizeMm(draft.height) !== null;
  const range = `${MIN_SIZE_MM / 10} to ${MAX_SIZE_MM / 10} cm`;
  const modeButton = (m: PhotoMode, label: string, testId: string) => (
    <button
      type="button"
      className={mode === m ? 'active' : undefined}
      aria-pressed={mode === m}
      data-testid={testId}
      disabled={m === 'line' && !p.photoReady}
      onClick={() => p.onMode(mode === m ? 'corners' : m)}
    >
      {label}
    </button>
  );
  return (
    <div className="cal-controls">
      <Section title="Perspective">
        <p className="hint">
          Drag the four corners onto the material in the photo, or move a focused corner with the
          arrow keys.
        </p>
        <button type="button" data-testid="reset-corners" onClick={p.onResetCorners}>
          Whole photo
        </button>
      </Section>

      <Section title="Scale / size">
        <div className="cal-size">
          <label>
            Width (cm)
            <input
              type="text"
              inputMode="decimal"
              data-testid="size-w"
              value={draft.width}
              readOnly={p.lineActive}
              aria-invalid={!widthOk}
              onChange={(e) => p.onWidth(e.target.value)}
            />
          </label>
          <label>
            Height (cm)
            <input
              type="text"
              inputMode="decimal"
              data-testid="size-h"
              value={draft.height}
              readOnly={p.lineActive}
              aria-invalid={!heightOk}
              onChange={(e) => p.onHeight(e.target.value)}
            />
          </label>
        </div>
        {(!widthOk || !heightOk) && (
          <p className="warn" role="alert" data-testid="size-error">
            Enter a size between {range}.
          </p>
        )}
        <div className="cal-line">
          {modeButton('line', 'Draw a line over a known length', 'mode-line')}
          {s.scale.line && (
            <>
              <label>
                Line length (cm)
                <input
                  type="text"
                  inputMode="decimal"
                  data-testid="line-length"
                  value={draft.lineLength}
                  disabled={!p.photoReady}
                  aria-invalid={draft.lineLength !== '' && !p.lineActive}
                  onChange={(e) => p.onLineLength(e.target.value)}
                />
              </label>
              <button type="button" data-testid="remove-line" onClick={p.onRemoveLine}>
                Remove line
              </button>
            </>
          )}
        </div>
        {p.lineActive && <p className="hint">The size follows the line while it has a length.</p>}
      </Section>

      <Section title="Neutral light">
        <div className="cal-line">
          {modeButton('pick', 'Pick a white or grey area', 'mode-pick')}
          {s.neutralLight.picked && (
            <button type="button" data-testid="clear-pick" onClick={p.onClearPick}>
              Clear
            </button>
          )}
        </div>
        <p className="hint" data-testid="pick-status">
          {s.neutralLight.picked ? 'Colour cast removed using the picked area.' : 'No area picked.'}
        </p>
        <Slider
          label="Exposure"
          id="exposure"
          value={s.neutralLight.exposure}
          min={0.25}
          max={3}
          step={0.05}
          left="Darker"
          right="Brighter"
          onChange={(exposure) => p.onSettings({ neutralLight: { ...s.neutralLight, exposure } })}
        />
      </Section>

      <Section title="Even out (optional)">
        <Slider
          label="Even out strength"
          id="even-out"
          value={s.evenOut}
          min={0}
          max={1}
          step={0.05}
          left="Off"
          right="Strong"
          onChange={(evenOut) => p.onSettings({ evenOut })}
        />
      </Section>

      <Section title="Hue / saturation">
        <Slider
          label="Hue"
          id="hue"
          value={s.hue}
          min={-180}
          max={180}
          step={1}
          onChange={(hue) => p.onSettings({ hue })}
        />
        <Slider
          label="Saturation"
          id="saturation"
          value={s.saturation}
          min={-1}
          max={1}
          step={0.05}
          onChange={(saturation) => p.onSettings({ saturation })}
        />
      </Section>

      <Section title="Seamless">
        <label className="cal-check">
          <input
            type="checkbox"
            data-testid="seamless"
            checked={s.seamless.on}
            onChange={(e) => p.onSettings({ seamless: { ...s.seamless, on: e.target.checked } })}
          />
          Blend tile edges
        </label>
        <Slider
          label="Blend width"
          id="blend-width"
          value={s.seamless.blendWidth}
          min={0}
          max={0.5}
          step={0.01}
          disabled={!s.seamless.on}
          onChange={(blendWidth) => p.onSettings({ seamless: { ...s.seamless, blendWidth } })}
        />
      </Section>

      <Section title="Relief">
        <Slider
          label="Relief strength"
          id="relief"
          value={s.relief}
          min={0}
          max={1}
          step={0.05}
          left="Flat"
          right="Deep"
          onChange={(relief) => p.onSettings({ relief })}
        />
      </Section>

      <Section title="Roughness">
        <Slider
          label="Roughness"
          id="roughness"
          // the slider reads matte to gloss, the material stores 1 matte .. 0 glossy
          value={1 - draft.roughness}
          min={0}
          max={1}
          step={0.05}
          left="Matte"
          right="Gloss"
          onChange={(gloss) => p.onDraft({ roughness: 1 - gloss })}
        />
      </Section>

      <Section title="Tiling">
        <select
          aria-label="Tiling"
          data-testid="tiling"
          value={draft.tiling}
          onChange={(e) => p.onDraft({ tiling: e.target.value as Tiling })}
        >
          <option value="repeat">Repeat</option>
          <option value="mirror">Mirror</option>
          <option value="stretch">Stretch (once, no repeat)</option>
        </select>
      </Section>
    </div>
  );
}
