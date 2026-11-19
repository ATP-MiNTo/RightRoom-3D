import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { formatLengthValue, tryParseLength } from '@rp/units';
import { FieldLabel, hintIdFor } from './InfoHint';
import type { HintKey } from './hints';

interface LengthFieldProps {
  label: string;
  /** Current value in mm. */
  value: number;
  onCommit: (mm: number) => void;
  testId?: string;
  disabled?: boolean;
  /** Clear the box after a commit instead of showing the stored value (relative edits). */
  clearOnCommit?: boolean;
  hint?: HintKey;
  /** Name for the hint icon when the label changes with the selection. */
  hintLabel?: string;
  /** Test id suffix for the hint icon where the same hint occurs more than once. */
  hintSuffix?: string;
}

/** Typed length input: accepts "40", "40 cm", "0.4 m", "400 mm"; commits on Enter or blur. */
export function LengthField({
  label,
  value,
  onCommit,
  testId,
  disabled,
  clearOnCommit,
  hint,
  hintLabel,
  hintSuffix,
}: LengthFieldProps) {
  const id = useId();
  // While the box has focus the typed text is kept; otherwise it mirrors the stored value.
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const cancelled = useRef(false);
  const shown = draft ?? (clearOnCommit ? '' : formatLengthValue(value));

  const commit = () => {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const text = draft ?? '';
    if (text.trim() === '') {
      setDraft(null);
      return;
    }
    const mm = tryParseLength(text);
    if (mm === null) {
      setError('Enter a length such as 40, 0.4 m or 400 mm');
      return;
    }
    setError('');
    setDraft(null);
    if (mm !== value || clearOnCommit) onCommit(mm);
  };

  return (
    <div className="field">
      <FieldLabel htmlFor={id} hint={hint} hintLabel={hintLabel} hintSuffix={hintSuffix}>
        {label}
      </FieldLabel>
      <input
        id={id}
        aria-describedby={hint ? hintIdFor(id) : undefined}
        data-testid={testId}
        value={shown}
        disabled={disabled}
        inputMode="decimal"
        aria-invalid={error !== ''}
        onFocus={() => setDraft((d) => d ?? shown)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            cancelled.current = true;
            setDraft(null);
            setError('');
            e.currentTarget.blur();
          }
        }}
      />
      <span className="unit">cm</span>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  onCommit: (n: number) => void;
  testId?: string;
  suffix?: string;
  disabled?: boolean;
  hint?: HintKey;
}

export function NumberField({
  label,
  value,
  onCommit,
  testId,
  suffix,
  disabled,
  hint,
}: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(value);
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft);
    setDraft(null);
    if (draft.trim() !== '' && Number.isFinite(n) && n !== value) onCommit(n);
  };
  return (
    <div className="field">
      <FieldLabel htmlFor={id} hint={hint}>
        {label}
      </FieldLabel>
      <input
        id={id}
        aria-describedby={hint ? hintIdFor(id) : undefined}
        data-testid={testId}
        value={shown}
        disabled={disabled}
        inputMode="decimal"
        onFocus={() => setDraft((d) => d ?? shown)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
      {suffix && <span className="unit">{suffix}</span>}
    </div>
  );
}

export function TextField({
  label,
  value,
  onCommit,
  testId,
  hint,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  testId?: string;
  hint?: HintKey;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const commit = () => {
    const next = draft?.trim();
    setDraft(null);
    if (next && next !== value) onCommit(next);
  };
  return (
    <div className="field">
      <FieldLabel htmlFor={id} hint={hint}>
        {label}
      </FieldLabel>
      <input
        id={id}
        aria-describedby={hint ? hintIdFor(id) : undefined}
        data-testid={testId}
        value={shown}
        onFocus={() => setDraft((d) => d ?? shown)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </div>
  );
}

export function SelectField(props: {
  id: string;
  label: string;
  hint: HintKey;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <FieldLabel htmlFor={props.id} hint={props.hint}>
        {props.label}
      </FieldLabel>
      <select
        id={props.id}
        aria-describedby={hintIdFor(props.id)}
        data-testid={props.id}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {props.options.map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** Fires on every move while the slider is dragged; nothing is committed yet. */
  onPreview?: (v: number) => void;
  /** Fires once when the slider is released (or a key moves it), changed or not: clear the preview here. */
  onEnd?: () => void;
  /** Fires after `onEnd` when the released value differs from the stored one. */
  onCommit: (v: number) => void;
  /** Text shown beside the slider for a value. */
  format?: (v: number) => string;
  testId?: string;
  hint?: HintKey;
  disabled?: boolean;
}

/**
 * A slider that commits once per gesture. The browser's `input` events (every move) drive the
 * preview and its own `change` event (on release, or on each keyboard step) commits, so dragging
 * makes one history entry rather than hundreds.
 */
export function SliderField({
  label,
  value,
  min,
  max,
  step,
  onPreview,
  onEnd,
  onCommit,
  format,
  testId,
  hint,
  disabled,
}: SliderFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;
  // true between the first move of a drag and its release
  const active = useRef(false);
  const release = useEffectEvent((v: number) => {
    active.current = false;
    setDraft(null);
    onEnd?.();
    if (v !== value) onCommit(v);
  });

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const onChange = () => release(Number(el.value));
    // a drag that ends where it started fires no change event, so its preview would stay
    const onLeave = () => {
      if (active.current) release(Number(el.value));
    };
    el.addEventListener('change', onChange);
    el.addEventListener('pointerup', onLeave);
    el.addEventListener('blur', onLeave);
    return () => {
      el.removeEventListener('change', onChange);
      el.removeEventListener('pointerup', onLeave);
      el.removeEventListener('blur', onLeave);
    };
  }, []);

  return (
    <div className="field">
      <FieldLabel htmlFor={id} hint={hint}>
        {label}
      </FieldLabel>
      <input
        ref={input}
        id={id}
        type="range"
        aria-describedby={hint ? hintIdFor(id) : undefined}
        data-testid={testId}
        min={min}
        max={max}
        step={step}
        value={shown}
        disabled={disabled}
        onChange={(e) => {
          // React also reports the release as a change; only the live moves are previews
          if (e.nativeEvent.type !== 'input') return;
          const v = Number(e.target.value);
          active.current = true;
          setDraft(v);
          onPreview?.(v);
        }}
      />
      <span className="unit" data-testid={testId ? `${testId}-value` : undefined}>
        {format ? format(shown) : String(shown)}
      </span>
    </div>
  );
}
