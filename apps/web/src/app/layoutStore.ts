import { create } from 'zustand';
import { loadLayout, saveLayout, type Layout } from './layout';

interface LayoutState extends Layout {
  /** Pass null to return a pane to its default size. */
  setSideW: (w: number | null) => void;
  setViewportH: (h: number | null) => void;
}

/** Pane sizes are UI state: they stay out of the project, its history and the project file. */
export const useLayoutStore = create<LayoutState>()((set, get) => {
  const apply = (patch: Partial<Layout>) => {
    set(patch);
    const { sideW, viewportH } = get();
    saveLayout({ sideW, viewportH });
  };
  return {
    ...loadLayout(),
    setSideW: (sideW) => apply({ sideW }),
    setViewportH: (viewportH) => apply({ viewportH }),
  };
});
