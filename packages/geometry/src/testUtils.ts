import type { GraphIn } from './types';

export function chain(points: [number, number][], t = 100, closed = true): GraphIn {
  const nodes: GraphIn['nodes'] = {};
  const walls: GraphIn['walls'] = {};
  points.forEach(([x, y], i) => (nodes[`n${i}`] = { x, y }));
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    walls[`w${i}`] = { id: `w${i}`, a: `n${i}`, b: `n${(i + 1) % points.length}`, thickness: t };
  }
  return { nodes, walls };
}
