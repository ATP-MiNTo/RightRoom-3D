import type { Id } from '@rp/schema';
import type { UiState } from '../store/uiStore';

/** 0 plain, 1 selected (or a member of a selected group), 2 armed for moving in 3D. */
export type Highlight = 0 | 1 | 2;

/** Per-object highlight from the UI state, small enough for a selector that re-renders only on change. */
export function highlightOf(
  ui: Pick<UiState, 'selection' | 'armedObject'>,
  id: Id,
  groupId: Id | undefined,
): Highlight {
  if (ui.armedObject !== null && (ui.armedObject === id || ui.armedObject === groupId)) return 2;
  const { kind, ids } = ui.selection;
  if (kind === 'object' && (ids.includes(id) || (groupId !== undefined && ids.includes(groupId))))
    return 1;
  return 0;
}

export const HIGHLIGHT_COLOURS = { 1: '#2f6fed', 2: '#ff9f1a' } as const;
export const HIGHLIGHT_EMISSIVE = { 0: 0, 1: 0.3, 2: 0.65 } as const;
