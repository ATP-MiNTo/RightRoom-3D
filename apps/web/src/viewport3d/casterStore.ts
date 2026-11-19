import { create } from 'zustand';
import type { Id } from '@rp/schema';

/**
 * The lights that currently cast shadows besides the sun and moon: the lamps (`ids`) and the
 * exterior windows whose sky light is on (`sky`, by opening id). Written by the caster selector,
 * read per light.
 */
export const useCasterStore = create<{ ids: ReadonlySet<Id>; sky: ReadonlySet<Id> }>()(() => ({
  ids: new Set(),
  sky: new Set(),
}));
