import { create } from 'zustand';
import type { Id } from '@rp/schema';

/** The lamps that currently cast shadows besides the sun and moon. Written by the caster selector, read per lamp. */
export const useCasterStore = create<{ ids: ReadonlySet<Id> }>()(() => ({ ids: new Set() }));
