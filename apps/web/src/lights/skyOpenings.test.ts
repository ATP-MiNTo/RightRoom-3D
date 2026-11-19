import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { addOpening, drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { skyOpeningsOf } from './skyOpenings';

const store = () => useProjectStore.getState();

function room() {
  drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
  drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
  drawWall({ x: 4000, y: 3000 }, { x: 0, y: 3000 }, 100);
  drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
}

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  room();
});

describe('skyOpeningsOf', () => {
  it('lists the windows of a room, not its doors', () => {
    expect(skyOpeningsOf(store().project)).toEqual([]);
    const wall = Object.keys(store().project.walls)[0]!;
    expect(addOpening(wall, 1100, 'fixedWindow', 'left')).toBeTruthy();
    expect(addOpening(wall, 3000, 'swingDoor', 'left')).toBeTruthy();
    const out = skyOpeningsOf(store().project);
    expect(out).toHaveLength(1);
    expect(out[0]!.width).toBe(1200);
  });

  it('is memoised: the same array until walls, nodes or openings change', () => {
    const wall = Object.keys(store().project.walls)[0]!;
    addOpening(wall, 1100, 'fixedWindow', 'left');
    const a = skyOpeningsOf(store().project);
    // an unrelated edit (the mood) keeps the identities of the three maps, so nothing is rebuilt
    store().commit('mood', (d) => {
      d.environment.mood = 'night';
    });
    expect(skyOpeningsOf(store().project)).toBe(a);
    // an opening edit recomputes
    addOpening(wall, 2300, 'casementWindow', 'left');
    const b = skyOpeningsOf(store().project);
    expect(b).not.toBe(a);
    expect(b).toHaveLength(2);
  });
});
