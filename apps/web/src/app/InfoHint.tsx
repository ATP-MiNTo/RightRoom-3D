import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { HINTS, type HintKey } from './hints';

const GAP = 4;
const EDGE = 8;

/** Id of the popover that belongs to the control with this id. */
export const hintIdFor = (controlId: string): string => `${controlId}-hint`;

interface InfoHintProps {
  hint: HintKey;
  /** What the hint is about, used for the icon's accessible name ("About {label}"). */
  label: string;
  /** Popover id; pass one so a control can point at it with aria-describedby. */
  popId?: string;
  /** Appended to the test id (`hint-<key>-<suffix>`) where the same hint occurs more than once. */
  suffix?: string;
}

/**
 * A small circled "i" button that explains a property. The explanation opens on hover, keyboard focus or
 * tap, and closes on Escape, blur, leaving with the mouse or pressing elsewhere.
 */
export function InfoHint({ hint, label, popId, suffix }: InfoHintProps) {
  const ownId = useId();
  const id = popId ?? hintIdFor(ownId);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || focus || pinned;
  const wrap = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  // True when the last press went down inside the popover, so the blur it causes does not close a pin.
  const pressInPop = useRef(false);

  const close = useCallback(() => {
    setHover(false);
    setFocus(false);
    setPinned(false);
  }, []);

  // The panels scroll, so the popover is fixed to the viewport and placed from the icon.
  const place = useCallback(() => {
    const b = button.current;
    const p = pop.current;
    if (!b || !p) return;
    const r = b.getBoundingClientRect();
    const w = p.offsetWidth;
    const h = p.offsetHeight;
    const left = Math.min(
      Math.max(EDGE, r.left + r.width / 2 - w / 2),
      Math.max(EDGE, window.innerWidth - w - EDGE),
    );
    const fitsBelow = r.bottom + GAP + h <= window.innerHeight - EDGE;
    p.style.left = `${left}px`;
    p.style.top = `${fitsBelow ? r.bottom + GAP : Math.max(EDGE, r.top - GAP - h)}px`;
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      pressInPop.current = !!pop.current?.contains(t);
      if (!wrap.current?.contains(t) && !pressInPop.current) close();
    };
    // Blur fires on press, before release, so the flag can be cleared once the press ends.
    const onPointerUp = () => {
      pressInPop.current = false;
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointerup', onPointerUp);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, close, place]);

  // A pinned hint closes on Escape wherever focus is. Dismissing it should not also clear the selection.
  useEffect(() => {
    if (!pinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pinned, close]);

  return (
    <span
      ref={wrap}
      className="info-hint-wrap"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onKeyDown={(e) => {
        // Only Escape on a focused or pinned hint is consumed; every other key reaches the app.
        if (e.key !== 'Escape' || !(focus || pinned)) return;
        e.stopPropagation();
        close();
      }}
    >
      <button
        ref={button}
        type="button"
        className="info-hint"
        aria-label={`About ${label}`}
        aria-describedby={id}
        aria-expanded={open}
        data-testid={suffix ? `hint-${hint}-${suffix}` : `hint-${hint}`}
        onFocus={() => setFocus(true)}
        onBlur={() => {
          setFocus(false);
          if (!pressInPop.current) setPinned(false);
          pressInPop.current = false;
        }}
        onClick={() => (pinned ? close() : setPinned(true))}
      >
        i
      </button>
      {createPortal(
        <span ref={pop} role="tooltip" id={id} className="info-pop" hidden={!open}>
          {HINTS[hint]}
        </span>,
        document.body,
      )}
    </span>
  );
}

interface FieldLabelProps {
  /** Id of the control this label names. */
  htmlFor: string;
  children: string;
  hint?: HintKey;
  /** Name for the icon when the label text is long or changes; defaults to the label text. */
  hintLabel?: string;
  /** Test id suffix for the icon where the same hint occurs more than once. */
  hintSuffix?: string;
}

/** A field label, followed by its info icon when it has a hint. The icon stays outside the label. */
export function FieldLabel({ htmlFor, children, hint, hintLabel, hintSuffix }: FieldLabelProps) {
  if (!hint) return <label htmlFor={htmlFor}>{children}</label>;
  return (
    <div className="field-label">
      <label htmlFor={htmlFor}>{children}</label>
      <InfoHint
        hint={hint}
        label={hintLabel ?? children}
        popId={hintIdFor(htmlFor)}
        suffix={hintSuffix}
      />
    </div>
  );
}

/**
 * A checkbox row with its info icon beside the label, so clicking the icon never toggles the box. The
 * checkbox must carry `id={controlId}` and `aria-describedby={hintIdFor(controlId)}`.
 */
export function CheckWithHint({
  hint,
  label,
  controlId,
  hintSuffix,
  children,
}: {
  hint: HintKey;
  label: string;
  controlId: string;
  hintSuffix?: string;
  children: ReactNode;
}) {
  return (
    <div className="check-with-hint">
      {children}
      <InfoHint hint={hint} label={label} popId={hintIdFor(controlId)} suffix={hintSuffix} />
    </div>
  );
}

/** A fieldset whose legend is the title alone; the info icon sits inside it but outside its name. */
export function HintGroup({
  title,
  hint,
  label,
  suffix,
  children,
}: {
  title: string;
  hint: HintKey;
  label?: string;
  suffix?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <fieldset aria-labelledby={titleId}>
      <legend>
        <span id={titleId}>{title}</span>{' '}
        <InfoHint hint={hint} label={label ?? title} suffix={suffix} />
      </legend>
      {children}
    </fieldset>
  );
}
