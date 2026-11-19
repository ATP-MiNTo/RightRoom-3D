import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

const GAP = 2;
const EDGE = 8;
/** Long enough to cross the gap between the button and the panel without closing. */
export const CLOSE_DELAY_MS = 150;

const CloseContext = createContext<() => void>(() => undefined);

/** For content inside a HoverMenu: closes the menu and returns focus to its button. */
export const useCloseMenu = (): (() => void) => useContext(CloseContext);

interface HoverMenuProps {
  /** Content of the button. */
  label: ReactNode;
  /** Accessible name for the button when its content is not text. */
  buttonLabel?: string;
  buttonTitle?: string;
  buttonTestId?: string;
  /** Extra class names for the button, for example `active`. */
  buttonClassName?: string;
  /** Sets `aria-pressed` on the button, for a menu whose tool is on. Omitted: no pressed state. */
  pressed?: boolean;
  /** Runs on every click of the button, besides the click pinning or unpinning the panel. */
  onButtonClick?: () => void;
  /** Accessible name of the panel. */
  panelLabel: string;
  panelTestId?: string;
  /** Rendered only while the menu is open. */
  children: ReactNode;
}

/**
 * A button with a panel under it. The panel opens on hover, on focus within and on click (a click
 * pins it, so touch works). It closes shortly after the pointer leaves unless it is pinned or
 * holds focus, on a press outside, and on Escape.
 */
export function HoverMenu({
  label,
  buttonLabel,
  buttonTitle,
  buttonTestId,
  buttonClassName,
  pressed,
  onButtonClick,
  panelLabel,
  panelTestId,
  children,
}: HoverMenuProps) {
  const panelId = useId();
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || focus || pinned;
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set while the menu itself moves focus to the button, so that focus does not reopen it.
  const quiet = useRef(false);

  const cancelTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => cancelTimer, [cancelTimer]);

  const close = useCallback(() => {
    cancelTimer();
    setHover(false);
    setFocus(false);
    setPinned(false);
  }, [cancelTimer]);

  const closeAndFocus = useCallback(() => {
    close();
    quiet.current = true;
    button.current?.focus();
    quiet.current = false;
  }, [close]);

  // The toolbar wraps and the panels scroll, so the panel is fixed to the viewport and placed
  // from the button.
  const place = useCallback(() => {
    const b = button.current;
    const p = panel.current;
    if (!b || !p) return;
    const r = b.getBoundingClientRect();
    const top = r.bottom + GAP;
    p.style.maxHeight = `${Math.max(80, window.innerHeight - top - EDGE)}px`;
    const w = p.offsetWidth;
    p.style.top = `${top}px`;
    p.style.left = `${Math.min(r.left, Math.max(EDGE, window.innerWidth - w - EDGE))}px`;
  }, []);

  // Runs after every render while open, because the content may change size.
  useLayoutEffect(() => {
    if (open) place();
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      // A hint popover is portalled out of the panel but belongs to it.
      if (wrap.current?.contains(t) || t?.closest?.('.info-pop')) return;
      close();
    };
    // Dismissing the menu should not also clear the selection, so Escape stops here.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      closeAndFocus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, close, closeAndFocus, place]);

  return (
    <div
      ref={wrap}
      className="hover-menu"
      onPointerEnter={() => {
        cancelTimer();
        setHover(true);
      }}
      onPointerLeave={() => {
        cancelTimer();
        timer.current = setTimeout(() => {
          timer.current = null;
          setHover(false);
        }, CLOSE_DELAY_MS);
      }}
      onFocus={() => {
        if (!quiet.current) setFocus(true);
      }}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (!next || !wrap.current?.contains(next)) setFocus(false);
      }}
    >
      <button
        ref={button}
        type="button"
        data-testid={buttonTestId}
        aria-label={buttonLabel}
        title={buttonTitle}
        className={buttonClassName}
        aria-pressed={pressed}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          onButtonClick?.();
          if (pinned) close();
          else setPinned(true);
        }}
      >
        {label}
      </button>
      <div
        ref={panel}
        id={panelId}
        role="group"
        aria-label={panelLabel}
        data-testid={panelTestId}
        className="hover-menu-panel"
        hidden={!open}
      >
        {open && <CloseContext.Provider value={closeAndFocus}>{children}</CloseContext.Provider>}
      </div>
    </div>
  );
}
