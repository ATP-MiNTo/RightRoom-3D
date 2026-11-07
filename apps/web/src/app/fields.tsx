import { useId, useRef, useState } from 'react';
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
