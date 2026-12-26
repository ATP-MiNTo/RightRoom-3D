import { useRef, type PointerEvent, type ReactNode } from 'react';
import {
  EDGE_GAP,
  MODULE_NAMES,
  SLOTS,
  SLOT_NAMES,
  clampRect,
  effectiveMiniCorner,
  effectivePropsRect,
  miniSize,
  moduleRole,
  otherView,
  resizeRect,
  slotOf,
  snapMiniCorner,
  type ModuleId,
  type ModuleRole,
  type Rect,
  type SlotId,
  type ViewId,
} from './layout';
import { useLayoutStore } from './layoutStore';
import { beginDrag } from './drag';
import { useWorkArea } from './workAreaStore';
import { DockIcon, MaximiseIcon, PopOutIcon, RestoreIcon, SwapIcon } from './icons';

/** Writes the floating Properties rectangle into CSS custom properties on its window. */
export function setPropsVars(el: HTMLElement, r: Rect): void {
  el.style.setProperty('--props-x', `${r.x}px`);
  el.style.setProperty('--props-y', `${r.y}px`);
  el.style.setProperty('--props-w', `${r.w}px`);
  el.style.setProperty('--props-h', `${r.h}px`);
}

const isControl = (t: EventTarget | null): boolean =>
  !!(t as Element | null)?.closest?.('button, select, input');

const isView = (id: ModuleId): id is ViewId => id !== 'props';

interface HeaderProps {
  id: ModuleId;
  role: ModuleRole;
  onDragStart: (e: PointerEvent<HTMLElement>) => void;
}

/** Title bar of a module: its name and the controls that apply in the current mode. */
export function ModuleHeader({ id, role, onDragStart }: HeaderProps) {
  const mode = useLayoutStore((s) => s.mode);
  const primary = useLayoutStore((s) => s.primary);
  const slot = useLayoutStore((s) => slotOf(s.slots, id));
  const name = MODULE_NAMES[id];
  const layout = useLayoutStore.getState;
  const fullScreen = mode === 'fullscreen' && primary === id;
  const swapHere = isView(id) && ((mode === 'split' && primary === id) || role === 'mini');
  const draggable = role === 'floating' || role === 'mini';

  return (
    <div
      className="module-header"
      data-testid={`header-${id}`}
      onDoubleClick={(e) => {
        if (isView(id) && !isControl(e.target)) layout().toggleFullScreen(id);
      }}
      onPointerDown={(e) => {
        if (draggable && !isControl(e.target)) onDragStart(e);
      }}
    >
      <span className="module-title">{name}</span>
      <span className="module-actions">
        {mode === 'default' && (
          <select
            data-testid={`move-${id}`}
            aria-label={`Move ${name} to`}
            value=""
            onChange={(e) => layout().moveModule(id, e.target.value as SlotId)}
          >
            <option value="">Move to…</option>
            {SLOTS.filter((s) => s !== slot).map((s) => (
              <option key={s} value={s}>
                {SLOT_NAMES[s]}
              </option>
            ))}
          </select>
        )}
        {swapHere && (
          <button
            type="button"
            className="icon-button"
            data-testid="swap-views"
            aria-label="Swap the two views"
            title="Swap the two views"
            onClick={() => layout().swapViews()}
          >
            <SwapIcon />
          </button>
        )}
        {mode === 'fullscreen' && role === 'main' && isView(id) && (
          <button
            type="button"
            className="icon-button"
            data-testid="show-other"
            aria-label={`Show ${MODULE_NAMES[otherView(id)]}`}
            title={`Show ${MODULE_NAMES[otherView(id)]}`}
            onClick={() => layout().toggleFullScreen(otherView(id))}
          >
            <SwapIcon />
          </button>
        )}
        {isView(id) && (
          <button
            type="button"
            className="icon-button"
            data-testid={`maximise-${id}`}
            aria-label={fullScreen ? `Restore ${name}` : `Maximise ${name}`}
            title={fullScreen ? 'Back to the previous layout' : 'Full screen'}
            onClick={() => layout().toggleFullScreen(id)}
          >
            {fullScreen ? <RestoreIcon /> : <MaximiseIcon />}
          </button>
        )}
        {id === 'props' && role === 'docked' && (
          <button
            type="button"
            className="icon-button"
            data-testid="popout-props"
            aria-label="Pop out Properties"
            title="Pop out into a floating window (Split layout)"
            onClick={() => layout().popOutProps()}
          >
            <PopOutIcon />
          </button>
        )}
        {id === 'props' && role === 'floating' && (
          <button
            type="button"
            className="icon-button"
            data-testid="dock-props"
            aria-label="Dock Properties"
            title="Dock back into the Default layout"
            onClick={() => layout().dockProps()}
          >
            <DockIcon />
          </button>
        )}
      </span>
    </div>
  );
}

/**
 * One module window. It is always rendered as a direct child of `main`, in a fixed order: the mode
 * and arrangement only change its data attributes, so the plan and the 3D view are never remounted.
 */
export function ModuleFrame({ id, children }: { id: ModuleId; children: ReactNode }) {
  const frame = useRef<HTMLElement>(null);
  const mode = useLayoutStore((s) => s.mode);
  const primary = useLayoutStore((s) => s.primary);
  const slot = useLayoutStore((s) => slotOf(s.slots, id));
  const storedCorner = useLayoutStore((s) => s.miniCorner);
  const propsRect = useLayoutStore((s) => s.propsRect);
  const workArea = useWorkArea((s) => s.area);
  const role = moduleRole({ mode, primary }, id);
  // The stored corner is the user's snap. The corner shown steps aside while Properties covers it.
  const corner =
    role === 'mini' && workArea
      ? effectiveMiniCorner(storedCorner, workArea, effectivePropsRect(propsRect, workArea))
      : storedCorner;
  const pane = mode === 'split' && isView(id) ? (primary === id ? 'left' : 'right') : undefined;

  // Pointer offsets are measured against the work area (the parent `main`).
  const geometry = () => {
    const el = frame.current;
    const area = el?.parentElement;
    if (!el || !area) return null;
    const a = area.getBoundingClientRect();
    const f = el.getBoundingClientRect();
    return {
      el,
      area: { w: a.width, h: a.height },
      start: { x: f.left - a.left, y: f.top - a.top, w: f.width, h: f.height },
    };
  };

  const dragWindow = (e: PointerEvent<HTMLElement>) => {
    const g = geometry();
    if (!g) return;
    const { el, area, start } = g;
    if (role === 'floating') {
      const at = (dx: number, dy: number) =>
        clampRect({ ...start, x: start.x + dx, y: start.y + dy }, area);
      beginDrag(e, 'moving', {
        live: (dx, dy) => setPropsVars(el, at(dx, dy)),
        commit: (dx, dy) => {
          if (dx !== 0 || dy !== 0) useLayoutStore.getState().setPropsRect(at(dx, dy));
        },
        cancel: () => setPropsVars(el, start),
      });
      return;
    }
    // the mini window: follow the pointer, then snap to a free corner on release
    const at = (dx: number, dy: number) => ({
      x: Math.min(Math.max(start.x + dx, 0), Math.max(0, area.w - start.w)),
      y: Math.min(Math.max(start.y + dy, 0), Math.max(0, area.h - start.h)),
    });
    const place = (p: { x: number; y: number }) => {
      el.style.setProperty('left', `${p.x}px`);
      el.style.setProperty('top', `${p.y}px`);
      el.style.setProperty('right', 'auto');
      el.style.setProperty('bottom', 'auto');
    };
    const clearInline = () =>
      ['left', 'top', 'right', 'bottom'].forEach((k) => el.style.removeProperty(k));
    beginDrag(e, 'moving', {
      live: (dx, dy) => place(at(dx, dy)),
      commit: (dx, dy) => {
        const p = at(dx, dy);
        const state = useLayoutStore.getState();
        const next = snapMiniCorner(
          { x: p.x + start.w / 2, y: p.y + start.h / 2 },
          miniSize(area, EDGE_GAP),
          area,
          effectivePropsRect(state.propsRect, area),
        );
        clearInline();
        state.setMiniCorner(next);
      },
      // A cancelled drag changes nothing: the window goes back to the corner it was in.
      cancel: clearInline,
    });
  };

  const resize = (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    const g = geometry();
    if (!g) return;
    const { el, area, start } = g;
    beginDrag(e, 'resizing-corner', {
      live: (dx, dy) => setPropsVars(el, resizeRect(start, dx, dy, area)),
      commit: (dx, dy) => {
        if (dx !== 0 || dy !== 0) {
          useLayoutStore.getState().setPropsRect(resizeRect(start, dx, dy, area));
        }
      },
      cancel: () => setPropsVars(el, start),
    });
  };

  return (
    <section
      ref={frame}
      className="module"
      aria-label={MODULE_NAMES[id]}
      data-testid={`module-${id}`}
      data-module={id}
      data-slot={slot}
      data-role={role}
      data-pane={pane}
      data-corner={role === 'mini' ? corner : undefined}
    >
      <ModuleHeader id={id} role={role} onDragStart={dragWindow} />
      {children}
      {id === 'props' && role === 'floating' && (
        <div
          className="props-resize"
          data-testid="props-resize"
          role="presentation"
          onPointerDown={resize}
        />
      )}
    </section>
  );
}
