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
}

/**
 * A small circled "i" button that explains a property. The explanation opens on hover, keyboard focus or
 * tap, and closes on Escape, blur, leaving with the mouse or pressing elsewhere.
 */
export function InfoHint({ hint, label, popId }: InfoHintProps) {
  const ownId = useId();
  const id = popId ?? hintIdFor(ownId);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || focus || pinned;
  const wrap = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLSpanElement>(null);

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
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Dismissing the explanation should not also clear the selection.
      e.stopPropagation();
      close();
    };
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!wrap.current?.contains(t) && !pop.current?.contains(t)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, close, place]);

  return (
    <span
      ref={wrap}
      className="info-hint-wrap"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onKeyDown={(e) => {
        // Keys pressed here must never reach the app's global shortcuts.
        e.stopPropagation();
        if (e.key === 'Escape') close();
      }}
    >
      <button
        ref={button}
        type="button"
        className="info-hint"
        aria-label={`About ${label}`}
        aria-describedby={id}
        aria-expanded={open}
        data-testid={`hint-${hint}`}
        onFocus={() => setFocus(true)}
        onBlur={() => {
          setFocus(false);
          setPinned(false);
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
}

/** A field label, followed by its info icon when it has a hint. The icon stays outside the label. */
export function FieldLabel({ htmlFor, children, hint, hintLabel }: FieldLabelProps) {
  if (!hint) return <label htmlFor={htmlFor}>{children}</label>;
  return (
    <div className="field-label">
      <label htmlFor={htmlFor}>{children}</label>
      <InfoHint hint={hint} label={hintLabel ?? children} popId={hintIdFor(htmlFor)} />
    </div>
  );
}

/** A checkbox row with its info icon beside the label, so clicking the icon never toggles the box. */
export function CheckWithHint({
  hint,
  label,
  children,
}: {
  hint: HintKey;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="check-with-hint">
      {children}
      <InfoHint hint={hint} label={label} />
    </div>
  );
}
