import { create } from 'zustand';
import {
  dockProps,
  enterMode,
  leaveFullScreen,
  loadLayout,
  otherView,
  popOutProps,
  saveLayout,
  swapSlots,
  toggleFullScreen,
  type Layout,
  type LayoutMode,
  type MiniCorner,
  type ModuleId,
  type Rect,
  type SlotId,
  type ViewId,
} from './layout';

interface LayoutState extends Layout {
  /** Pass null to return a pane to its default size. */
  setSideW: (w: number | null) => void;
  setViewportH: (h: number | null) => void;
  setSplitW: (w: number | null) => void;
  setMode: (mode: LayoutMode) => void;
  moveModule: (id: ModuleId, slot: SlotId) => void;
  toggleFullScreen: (view: ViewId) => void;
  leaveFullScreen: () => void;
  swapViews: () => void;
  popOutProps: () => void;
  dockProps: () => void;
  /** Pass null to return Properties to its default position. */
  setPropsRect: (rect: Rect | null) => void;
  setMiniCorner: (corner: MiniCorner) => void;
}

const layoutOf = (s: LayoutState): Layout => ({
  sideW: s.sideW,
  viewportH: s.viewportH,
  splitW: s.splitW,
  mode: s.mode,
  slots: s.slots,
  primary: s.primary,
  prevMode: s.prevMode,
  propsRect: s.propsRect,
  miniCorner: s.miniCorner,
});

/** The layout is UI state: it stays out of the project, its history and the project file. */
export const useLayoutStore = create<LayoutState>()((set, get) => {
  const apply = (patch: Partial<Layout>) => {
    set(patch);
    saveLayout(layoutOf(get()));
  };
  const change = (fn: (l: Layout) => Layout) => {
    const before = layoutOf(get());
    const after = fn(before);
    if (after !== before) apply(after);
  };
  return {
    ...loadLayout(),
    setSideW: (sideW) => apply({ sideW }),
    setViewportH: (viewportH) => apply({ viewportH }),
    setSplitW: (splitW) => apply({ splitW }),
    setMode: (mode) => change((l) => enterMode(l, mode)),
    moveModule: (id, slot) =>
      change((l) => {
        const slots = swapSlots(l.slots, id, slot);
        return slots === l.slots ? l : { ...l, slots };
      }),
    toggleFullScreen: (view) => change((l) => toggleFullScreen(l, view)),
    leaveFullScreen: () => change(leaveFullScreen),
    swapViews: () => change((l) => ({ ...l, primary: otherView(l.primary) })),
    popOutProps: () => change(popOutProps),
    dockProps: () => change(dockProps),
    setPropsRect: (propsRect) => apply({ propsRect }),
    setMiniCorner: (miniCorner) => apply({ miniCorner }),
  };
});
