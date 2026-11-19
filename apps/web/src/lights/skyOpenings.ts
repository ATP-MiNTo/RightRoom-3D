import { skyOpenings, type SkyOpening } from '@rp/geometry';
import type { Project } from '@rp/schema';
import { graphOf } from '../store/graph';

type Source = Pick<Project, 'nodes' | 'walls' | 'openings'>;

let last: { nodes: unknown; walls: unknown; openings: unknown; out: readonly SkyOpening[] } | null =
  null;

/**
 * The exterior windows of the project, memoised on the identity of the nodes, walls and openings
 * maps: the store keeps those identities until one of them changes, so the room detection behind
 * it runs only then (a lamp, object or time edit costs a few comparisons).
 */
export function skyOpeningsOf(p: Source): readonly SkyOpening[] {
  if (last && last.nodes === p.nodes && last.walls === p.walls && last.openings === p.openings) {
    return last.out;
  }
  const out = skyOpenings(graphOf(p), Object.values(p.openings));
  last = { nodes: p.nodes, walls: p.walls, openings: p.openings, out };
  return out;
}
