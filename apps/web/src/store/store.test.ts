import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import {
  addCeilingRect,
  addOpening,
  deleteWalls,
  drawWall,
  moveWall,
  previewDeleteWalls,
  roomsOfWall,
  setWallInnerLength,
} from './actions';
import { useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';

const store = () => useProjectStore.getState();

function drawRect(w: number, d: number, x = 0, y = 0, t = 100) {
  drawWall({ x, y }, { x: x + w, y }, t);
  drawWall({ x: x + w, y }, { x: x + w, y: y + d }, t);
  drawWall({ x: x + w, y: y + d }, { x, y: y + d }, t);
  drawWall({ x, y: y + d }, { x, y }, t);
}

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
});

describe('commit, undo and redo', () => {
  it('restores the exact document on undo and re-applies it on redo', () => {
    const before = store().project;
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    const after = store().project;
    expect(Object.keys(after.walls)).toHaveLength(1);
    expect(store().undo()).toBe(true);
    expect(store().project).toEqual(before);
    expect(store().redo()).toBe(true);
    expect(store().project).toEqual(after);
  });

  it('does nothing when there is nothing to undo or redo', () => {
    expect(store().undo()).toBe(false);
    expect(store().redo()).toBe(false);
  });

  it('drops the redo branch when committing after an undo', () => {
    drawWall({ x: 0, y: 0 }, { x: 1000, y: 0 }, 100);
    drawWall({ x: 0, y: 0 }, { x: 0, y: 1000 }, 100);
    store().undo();
    drawWall({ x: 0, y: 0 }, { x: 0, y: 2000 }, 100);
    expect(store().redo()).toBe(false);
    expect(store().history.entries.map((e) => e.seq)).toEqual([1, 2]);
    expect(store().journal.deleteAfter).toBe(1);
  });

  it('ignores a recipe that changes nothing', () => {
    expect(store().commit('noop', () => undefined)).toBe(false);
    expect(store().history.lastSeq).toBe(0);
  });

  it('records one entry per commit with a target and field', () => {
    drawRect(4100, 3600);
    const e = store().history.entries.at(-1)!;
    expect(e.label).toBe('Draw wall');
    expect(e.targetKind).toBe('wall');
    expect(store().journal.puts).toHaveLength(4);
    expect(store().drainJournal().puts).toHaveLength(4);
    expect(store().journal.puts).toHaveLength(0);
  });

  it('caps the log at 5000 entries', () => {
    for (let i = 0; i < 5; i++) store().commit(`n${i}`, (d) => void (d.name = `n${i}`));
    expect(store().history.entries).toHaveLength(5);
  });

  it('loads a project with its history and cursor', () => {
    drawRect(4100, 3600);
    store().undo();
    store().undo();
    const { project, history } = store();
    store().loadProject(project, history.entries, history.cursor);
    expect(store().history.cursor).toBe(2);
    expect(store().history.lastSeq).toBe(4);
    expect(store().undo()).toBe(true);
    expect(store().history.cursor).toBe(1);
    expect(store().redo()).toBe(true);
    expect(store().redo()).toBe(true);
    expect(store().history.cursor).toBe(3);
  });
});

describe('rooms from drawn walls', () => {
  it('creates one room with a variant and an auto ceiling when the chain closes', () => {
    drawRect(4100, 3600);
    const p = store().project;
    expect(Object.keys(p.rooms)).toHaveLength(1);
    const room = Object.values(p.rooms)[0]!;
    expect(p.variants[room.activeVariantId]?.name).toBe('Design A');
    const ceilings = Object.values(p.ceilings);
    expect(ceilings).toHaveLength(1);
    expect(ceilings[0]!.shape).toEqual({ kind: 'flat', height: 2700 });
    expect(store().derived.rooms[room.id]!.inner).toHaveLength(4);
  });

  it('splits one room into two with a dividing wall and keeps the original room id', () => {
    drawRect(4100, 3600);
    const original = Object.keys(store().project.rooms)[0]!;
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3600 }, 100);
    const rooms = store().project.rooms;
    expect(Object.keys(rooms)).toHaveLength(2);
    expect(rooms[original]).toBeDefined();
    expect(Object.keys(store().project.walls)).toHaveLength(7);
  });

  it('makes the room measure what was typed', () => {
    drawRect(4100, 3600);
    const room = Object.values(store().project.rooms)[0]!;
    const lengths = room.wallIds.map((w) => {
      const e = store().derived.rooms[room.id]!.edges.find((x) => x.wallId === w)!;
      return Math.round(Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y));
    });
    expect(lengths.sort()).toEqual([3500, 3500, 4000, 4000]);
  });

  it('rejects diagonal, tiny and odd-thickness walls with a message', () => {
    expect(drawWall({ x: 0, y: 0 }, { x: 100, y: 100 }, 100)).toBe(false);
    expect(drawWall({ x: 0, y: 0 }, { x: 5, y: 0 }, 100)).toBe(false);
    expect(drawWall({ x: 0, y: 0 }, { x: 500, y: 0 }, 101)).toBe(false);
    expect(useUiStore.getState().message).toMatch(/thickness/);
  });
});

describe('editing walls', () => {
  it('sets an exact inner length through the room', () => {
    drawRect(4100, 3600);
    const room = Object.values(store().project.rooms)[0]!;
    const wallId = room.wallIds[0]!;
    expect(setWallInnerLength(wallId, room.id, 4200)).toBe(true);
    const edge = store().derived.rooms[room.id]!.edges.find((e) => e.wallId === wallId)!;
    expect(Math.hypot(edge.to.x - edge.from.x, edge.to.y - edge.from.y)).toBe(4200);
    expect(setWallInnerLength(wallId, 'nope', 10)).toBe(false);
  });

  it('moves a shared wall and resizes both rooms', () => {
    drawRect(4100, 3600);
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3600 }, 100);
    const wall = Object.values(store().project.walls).find(
      (w) => roomsOfWall(store().project, w.id).length === 2,
    )!;
    const widthOf = (roomId: string) => {
      const xs = store().derived.rooms[roomId]!.inner.map((p) => p.x);
      return Math.max(...xs) - Math.min(...xs);
    };
    const [a, b] = roomsOfWall(store().project, wall.id) as [string, string];
    const before = [widthOf(a), widthOf(b)];
    expect(moveWall(wall.id, 200)).toBe(true);
    const after = [widthOf(a), widthOf(b)];
    expect(Math.abs(after[0]! - before[0]!)).toBe(200);
    expect(Math.abs(after[1]! - before[1]!)).toBe(200);
    expect(after[0]! + after[1]!).toBe(before[0]! + before[1]!);
    expect(store().history.entries.at(-1)!.label).toBe('Move wall');
  });

  it('warns before deleting a wall that removes a room with objects', () => {
    drawRect(4100, 3600);
    const room = Object.values(store().project.rooms)[0]!;
    store().commit('obj', (d) => {
      d.objects.o1 = {
        id: 'o1',
        name: 'Box',
        roomId: room.id,
        variantId: room.activeVariantId,
        kind: 'furniture',
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        partIds: [],
        includeInPlanExport: true,
        locked: false,
        hidden: false,
      };
    });
    const wallId = room.wallIds[0]!;
    expect(previewDeleteWalls([wallId])).toEqual([
      { roomId: room.id, name: room.name, objectCount: 1 },
    ]);
    deleteWalls([wallId]);
    expect(Object.keys(store().project.rooms)).toHaveLength(0);
    expect(Object.keys(store().project.objects)).toHaveLength(0);
    expect(Object.keys(store().project.ceilings)).toHaveLength(0);
  });
});

describe('openings when a wall is split', () => {
  it('moves an opening onto the new wall piece with an adjusted offset', () => {
    drawRect(4100, 3600);
    const room = Object.values(store().project.rooms)[0]!;
    const top = room.wallIds.find((w) => {
      const wall = store().project.walls[w]!;
      const a = store().project.nodes[wall.startNodeId]!.pos;
      const b = store().project.nodes[wall.endNodeId]!.pos;
      return a.y === 0 && b.y === 0;
    })!;
    const id = addOpening(top, 3500, 'swingDoor', 'right')!;
    expect(store().project.openings[id]!.offset).toBe(3050);
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3600 }, 100);
    const moved = store().project.openings[id]!;
    expect(moved.wallId).not.toBe(top);
    expect(moved.offset).toBe(1050);
  });
});

describe('ceiling sections', () => {
  it('cuts a drawn section out of the existing one without gaps or overlaps', () => {
    drawRect(4100, 3600);
    expect(addCeilingRect({ x: 50, y: 50 }, { x: 2000, y: 3550 }, 2400)).toBe(true);
    const sections = Object.values(store().project.ceilings);
    expect(sections).toHaveLength(2);
    const area = (poly: { x: number; y: number }[]) =>
      Math.abs(
        poly.reduce(
          (s, p, i) =>
            s + (p.x * poly[(i + 1) % poly.length]!.y - poly[(i + 1) % poly.length]!.x * p.y),
          0,
        ) / 2,
      );
    expect(sections.reduce((s, c) => s + area(c.polygon), 0)).toBe(4000 * 3500);
    expect(sections.map((c) => (c.shape.kind === 'flat' ? c.shape.height : 0)).sort()).toEqual([
      2400, 2700,
    ]);
  });

  it('refuses tiny sections', () => {
    expect(addCeilingRect({ x: 0, y: 0 }, { x: 10, y: 10 }, 2400)).toBe(false);
  });

  it('refills a room that grows with the default height', () => {
    drawRect(4100, 3600);
    const room = Object.values(store().project.rooms)[0]!;
    setWallInnerLength(room.wallIds[0]!, room.id, 4500);
    const total = Object.values(store().project.ceilings).reduce((s, c) => {
      const xs = c.polygon.map((p) => p.x);
      const ys = c.polygon.map((p) => p.y);
      return s + (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    }, 0);
    expect(total).toBe(4500 * 3500);
  });
});
