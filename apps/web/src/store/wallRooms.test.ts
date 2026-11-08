import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { drawWall, renameRoom } from './actions';
import { useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';
import { faceLabels, roomNamesOnFaces, wallPhrase } from './wallRooms';

const store = () => useProjectStore.getState();
const labels = (wallId: string) => faceLabels(store().project, store().derived, wallId);
const onlyWall = () => Object.keys(store().project.walls)[0]!;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
});

function rect(w: number, d: number, x = 0, y = 0) {
  drawWall({ x, y }, { x: x + w, y }, 100);
  drawWall({ x: x + w, y }, { x: x + w, y: y + d }, 100);
  drawWall({ x: x + w, y: y + d }, { x, y: y + d }, 100);
  drawWall({ x, y: y + d }, { x, y }, 100);
}

describe('faceRooms and faceLabels', () => {
  it('uses compass names for a free-standing horizontal wall', () => {
    drawWall({ x: 0, y: 0 }, { x: 2000, y: 0 }, 100);
    expect(labels(onlyWall())).toEqual({
      left: 'Top side',
      right: 'Bottom side',
      auto: 'Both sides',
    });
  });

  it('uses compass names from the real direction for a vertical wall', () => {
    drawWall({ x: 0, y: 0 }, { x: 0, y: 2000 }, 100);
    // Drawn downward: the left face looks to +x, which is the right of the screen.
    expect(labels(onlyWall())).toMatchObject({ left: 'Right side', right: 'Left side' });
    store().loadProject(createEmptyProject('Test'));
    drawWall({ x: 0, y: 2000 }, { x: 0, y: 0 }, 100);
    expect(labels(onlyWall())).toMatchObject({ left: 'Left side', right: 'Right side' });
  });

  it('names a room face and calls the other one Outside, on a downward-drawn wall', () => {
    rect(4000, 3000);
    const roomId = Object.keys(store().project.rooms)[0]!;
    renameRoom(roomId, 'Kitchen');
    const east = Object.values(store().project.walls).find((w) => {
      const a = store().project.nodes[w.startNodeId]!.pos;
      const b = store().project.nodes[w.endNodeId]!.pos;
      return a.x === 4000 && b.x === 4000 && b.y > a.y;
    })!;
    expect(store().derived.faceRooms.get(east.id)).toEqual({ left: null, right: roomId });
    expect(labels(east.id)).toEqual({
      left: 'Outside',
      right: 'Kitchen side',
      auto: 'Outside',
    });
    expect(roomNamesOnFaces(store().project, store().derived, east.id)).toEqual([null, 'Kitchen']);
  });

  it('shows an empty room name as Unnamed room side', () => {
    rect(4000, 3000);
    // renameRoom refuses an empty name, so blank the name the way old saved data could have it.
    const roomId = Object.keys(store().project.rooms)[0]!;
    store().commit('Blank name', (d) => void (d.rooms[roomId]!.name = ''));
    const top = Object.values(store().project.walls)[0]!;
    expect(labels(top.id).right).toBe('Unnamed room side');
    expect(wallPhrase(store().project, store().derived, top.id)).toBe('the Unnamed room wall');
  });

  it('adds the compass name when both labels are equal', () => {
    rect(4000, 3000);
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3000 }, 100);
    for (const id of Object.keys(store().project.rooms)) renameRoom(id, 'Kitchen');
    const shared = Object.values(store().project.walls).find(
      (w) =>
        Object.values(store().project.rooms).filter((r) => r.wallIds.includes(w.id)).length === 2,
    )!;
    expect(labels(shared.id)).toMatchObject({
      left: 'Kitchen side (Right)',
      right: 'Kitchen side (Left)',
      auto: 'Both sides',
    });
    expect(wallPhrase(store().project, store().derived, shared.id)).toBe(
      'the wall between Kitchen and Kitchen',
    );
  });

  it('names a wall with no room generically', () => {
    drawWall({ x: 0, y: 0 }, { x: 2000, y: 0 }, 100);
    expect(wallPhrase(store().project, store().derived, onlyWall())).toBe('a wall on this line');
  });

  it('returns blank labels for an unknown wall', () => {
    expect(labels('ghost')).toEqual({ left: '', right: '', auto: '' });
  });
});
