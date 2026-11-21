import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildWallSnapIndex,
  bulkheads,
  coverageGaps,
  growSideOf,
  orthoIntersectionArea,
  overlapArea,
  pointInPoly,
  totalArea,
} from '@rp/geometry';
import { createEmptyProject, type Id, type Project } from '@rp/schema';
import {
  addCeilingRect,
  addOpening,
  deleteWalls,
  drawWall,
  moveWall,
  setWallTrim,
  setTrimDimension,
  DEFAULT_CROWN,
  previewDeleteWalls,
  renameRoom,
  roomsOfWall,
  setWallGrow,
  setCeilingHeight,
  setRoomCeilingHeight,
  setOpeningGap,
  setWallInnerLength,
  updateOpening,
  setWallThickness,
} from './actions';
import { allDirty, computeDirty, emptyDirty } from './dirty';
import { gapsOf } from './graph';
import { canUndoAt } from './history';
import { mergeJournal } from './journal';
import { roomBaseHeight, sectionsInRoom } from './roomCeilings';
import { useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';

const store = () => useProjectStore.getState();

const rectPoly = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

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

  it('drops abandoned redo entries from the journal that is still waiting to be saved', () => {
    const rename = (name: string) => store().commit(name, (d) => void (d.name = name));
    rename('one');
    rename('two');
    store().undo();
    store().undo();
    rename('three');
    expect(store().journal.puts.map((p) => [p.seq, p.label])).toEqual([[1, 'three']]);
    expect(store().journal.deleteAfter).toBe(0);
  });

  it('keeps journal entries that are still on the current branch', () => {
    const rename = (name: string) => store().commit(name, (d) => void (d.name = name));
    rename('one');
    rename('two');
    store().undo();
    rename('three');
    expect(store().journal.puts.map((p) => [p.seq, p.label])).toEqual([
      [1, 'one'],
      [2, 'three'],
    ]);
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

describe('jumpTo', () => {
  const rename = (name: string) => store().commit(name, (d) => void (d.name = name));
  const five = () => {
    for (let i = 1; i <= 5; i++) {
      store().commit(`s${i}`, (d) => void (d.name = `n${i}`));
    }
  };
  const sets = () => {
    let n = 0;
    const off = useProjectStore.subscribe(() => n++);
    return { count: () => n, off };
  };

  it('going back across 5 steps equals repeated undo, in one set', () => {
    five();
    const top = store().project;
    const states: Project[] = [top];
    for (let i = 0; i < 5; i++) {
      store().undo();
      states.push(store().project);
    }
    for (let i = 0; i < 5; i++) store().redo();
    const spy = sets();
    expect(store().jumpTo(0)).toBe(true);
    expect(spy.count()).toBe(1);
    spy.off();
    expect(store().project).toEqual(states[5]);
    expect(store().history.cursor).toBe(0);
    expect(store().history.lastSeq).toBe(5);
    expect(store().change.kind).toBe('undo');
    expect(store().saveStatus).toBe('unsaved');
  });

  it('going forward across 5 steps equals repeated redo, in one set', () => {
    five();
    const top = store().project;
    for (let i = 0; i < 5; i++) store().undo();
    const spy = sets();
    expect(store().jumpTo(5)).toBe(true);
    expect(spy.count()).toBe(1);
    spy.off();
    expect(store().project).toEqual(top);
    expect(store().history.cursor).toBe(5);
    expect(store().change.kind).toBe('redo');
  });

  it('jumps to a middle entry from either side and derives the same scene', () => {
    drawRect(4100, 3600);
    const at2 = (() => {
      store().undo();
      store().undo();
      return store().project;
    })();
    store().redo();
    store().redo();
    store().redo();
    expect(store().jumpTo(2)).toBe(true);
    expect(store().project).toEqual(at2);
    expect(store().jumpTo(4)).toBe(true);
    expect(Object.keys(store().project.rooms)).toHaveLength(1);
  });

  it('refuses a seq out of range, the current seq, and a fraction', () => {
    five();
    store().jumpTo(3);
    const v = store().change.version;
    for (const bad of [-1, 6, 3, 1.5, NaN]) expect(store().jumpTo(bad)).toBe(false);
    expect(store().change.version).toBe(v);
    expect(store().history.cursor).toBe(3);
  });

  it('keeps the redo branch until the next commit', () => {
    five();
    store().jumpTo(1);
    expect(store().history.lastSeq).toBe(5);
    rename('fresh');
    expect(store().history.lastSeq).toBe(2);
  });

  it('stops at the oldest kept entry after the cap trimmed the log', () => {
    five();
    const { project, history } = store();
    // Entries 1 and 2 were trimmed away; 3 to 5 are kept.
    store().loadProject(project, history.entries.slice(2), 5);
    expect(store().jumpTo(2)).toBe(true);
    expect(store().jumpTo(1)).toBe(false);
    expect(store().jumpTo(0)).toBe(false);
    expect(store().history.cursor).toBe(2);
    expect(store().jumpTo(5)).toBe(true);
  });

  it('undo fails cleanly when its entry was trimmed, and canUndoAt says so', () => {
    five();
    const { project, history } = store();
    store().loadProject(project, history.entries.slice(2), 2);
    expect(canUndoAt(store().history)).toBe(false);
    expect(store().undo()).toBe(false);
    expect(store().redo()).toBe(true);
    expect(canUndoAt(store().history)).toBe(true);
    expect(canUndoAt({ entries: [], cursor: 0 })).toBe(false);
  });
});

describe('revertEntry and restoreTo', () => {
  const rename = (name: string) => store().commit(name, (d) => void (d.name = name));
  const five = () => {
    for (let i = 1; i <= 5; i++) {
      store().commit(`s${i}`, (d) => void (d.name = `n${i}`));
    }
  };
  const sets = () => {
    let n = 0;
    const off = useProjectStore.subscribe(() => n++);
    return { count: () => n, off };
  };

  it('reverts one older change exactly, as one new undoable entry', () => {
    rename('Renamed');
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    const top = store().project;
    const spy = sets();
    expect(store().revertEntry(1)).toBe(true);
    expect(spy.count()).toBe(1);
    spy.off();
    // only the name went back; the wall drawn later stays as it was
    expect(store().project).toEqual({ ...top, name: 'Test' });
    expect(store().history).toMatchObject({ cursor: 3, lastSeq: 3 });
    const e = store().history.entries.at(-1)!;
    expect(e.label).toBe('Revert: Renamed');
    expect(e.patches).toEqual(store().history.entries[0]!.inverse);
    expect(store().journal.puts.at(-1)).toBe(e);
    expect(store().change.kind).toBe('commit');
    expect(store().undo()).toBe(true);
    expect(store().project).toEqual(top);
    expect(store().redo()).toBe(true);
    expect(store().project.name).toBe('Test');
  });

  it('reverting the newest entry gives the same document as undo', () => {
    drawRect(4100, 3600);
    const top = store().project;
    store().undo();
    const undone = store().project;
    store().redo();
    expect(store().project).toEqual(top);
    expect(store().revertEntry(4)).toBe(true);
    expect(store().project).toEqual(undone);
    expect(store().history.lastSeq).toBe(5);
  });

  it('reverts a wall change behind a later unrelated edit and reconciles the rooms', () => {
    drawRect(4100, 3600);
    const before = store().project;
    const wallId = Object.keys(before.walls)[0]!;
    expect(setWallThickness(wallId, 200)).toBe(true);
    rename('Later');
    expect(store().revertEntry(5)).toBe(true);
    const p = store().project;
    expect(p.walls).toEqual(before.walls);
    expect(p.nodes).toEqual(before.nodes);
    expect(p.rooms).toEqual(before.rooms);
    expect(p.name).toBe('Later');
  });

  it('refuses a revert that a later entry blocks, and changes nothing', () => {
    rename('one');
    rename('two');
    const v = store().change.version;
    expect(store().revertEntry(1)).toBe(false);
    expect(store().change.version).toBe(v);
    expect(store().history.lastSeq).toBe(2);
    expect(store().revertEntry(2)).toBe(true);
    expect(store().project.name).toBe('one');
  });

  it('refuses a revert that would leave a later object pointing at a removed room', () => {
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
    const top = store().project;
    expect(store().revertEntry(4)).toBe(false);
    expect(store().project).toBe(top);
  });

  it('refuses entries in the redo branch, out of range and trimmed', () => {
    five();
    store().jumpTo(3);
    for (const bad of [4, 5, 0, 6, 1.5, NaN]) expect(store().revertEntry(bad)).toBe(false);
    for (const bad of [3, 4, 5, -1, 2.5]) expect(store().restoreTo(bad)).toBe(false);
    expect(store().history).toMatchObject({ cursor: 3, lastSeq: 5 });

    store().jumpTo(5);
    const { project, history } = store();
    // Entries 1 and 2 were trimmed away; 3 to 5 are kept.
    store().loadProject(project, history.entries.slice(2), 5);
    expect(store().revertEntry(1)).toBe(false);
    expect(store().revertEntry(2)).toBe(false);
    expect(store().restoreTo(2)).toBe(false);
    expect(store().restoreTo(0)).toBe(false);
    expect(store().history.lastSeq).toBe(5);
    expect(store().restoreTo(3)).toBe(true);
    expect(store().project.name).toBe('n3');
  });

  it('restores to the entry before the cursor like one undo, as a new entry', () => {
    five();
    const top = store().project;
    store().undo();
    const undone = store().project;
    store().redo();
    expect(store().restoreTo(4)).toBe(true);
    expect(store().project).toEqual(undone);
    expect(store().history).toMatchObject({ cursor: 6, lastSeq: 6 });
    expect(store().history.entries.at(-1)!.label).toBe('Restore to: s4');
    expect(store().undo()).toBe(true);
    expect(store().project).toEqual(top);
  });

  it('restoring several steps back equals repeated undo, in one set and one entry', () => {
    drawRect(4100, 3600);
    rename('Later');
    const top = store().project;
    for (let i = 0; i < 4; i++) store().undo();
    const at1 = store().project;
    store().jumpTo(5);
    const spy = sets();
    expect(store().restoreTo(1)).toBe(true);
    expect(spy.count()).toBe(1);
    spy.off();
    expect(store().project).toEqual(at1);
    expect(store().history.entries).toHaveLength(6);
    expect(store().undo()).toBe(true);
    expect(store().project).toEqual(top);
    expect(store().restoreTo(0)).toBe(true);
    expect(Object.keys(store().project.walls)).toHaveLength(0);
    expect(store().project.name).toBe('Test');
    expect(store().history.entries.at(-1)!.label).toBe('Restore to: Start');
  });

  it('drops the redo branch like any commit', () => {
    five();
    store().jumpTo(4);
    expect(store().revertEntry(2)).toBe(false);
    store().jumpTo(3);
    rename('x');
    store().undo();
    expect(store().restoreTo(1)).toBe(true);
    expect(store().history).toMatchObject({ cursor: 4, lastSeq: 4 });
    expect(store().redo()).toBe(false);
    expect(store().journal.deleteAfter).toBe(3);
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

  it('splits the top wall at its midpoint into a T-joint', () => {
    drawRect(4100, 3600);
    const nodesBefore = Object.keys(store().project.nodes).length;
    drawWall({ x: 2050, y: 0 }, { x: 2050, y: 3600 }, 100);
    const p = store().project;
    const split = Object.values(p.nodes).filter((n) => n.pos.x === 2050 && n.pos.y === 0);
    expect(split).toHaveLength(1);
    expect(Object.keys(p.nodes)).toHaveLength(nodesBefore + 2);
    const touching = Object.values(p.walls).filter(
      (w) => w.startNodeId === split[0]!.id || w.endNodeId === split[0]!.id,
    );
    expect(touching).toHaveLength(3);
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

type Wall2 = Project['walls'][string];

describe('wall thickness and grow side', () => {
  const walls = () => Object.values(store().project.walls);
  const posOf = (id: Id) => store().project.nodes[id]!.pos;
  /** Walls whose two nodes both satisfy the test, e.g. the top edge of the plan. */
  const wallsWhere = (f: (a: { x: number; y: number }, b: { x: number; y: number }) => boolean) =>
    walls().filter((w) => f(posOf(w.startNodeId), posOf(w.endNodeId)));
  const topWalls = () => wallsWhere((a, b) => a.y === b.y && a.y <= 0);
  const topWall = () => topWalls()[0]!;
  /** Inner size of a room, from its derived inner polygon. */
  const innerSize = (roomId: Id) => {
    const pts = store().derived.rooms[roomId]!.inner;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return {
      w: Math.max(...xs) - Math.min(...xs),
      d: Math.max(...ys) - Math.min(...ys),
      minX: Math.min(...xs),
      minY: Math.min(...ys),
    };
  };
  const roomId = () => Object.keys(store().project.rooms)[0]!;
  const snapshot = (): { project: Project; entries: number } => ({
    project: store().project,
    entries: store().history.entries.length,
  });
  const sideRooms = () => {
    const ids = Object.keys(store().project.rooms);
    const sorted = ids.sort((a, b) => innerSize(a).minX - innerSize(b).minX);
    return { a: sorted[0]!, b: sorted[1]! };
  };

  it('grows an outer wall outward by default so the inner size is unchanged', () => {
    drawRect(4100, 3600);
    const top = topWall();
    expect(innerSize(roomId())).toMatchObject({ w: 4000, d: 3500 });
    expect(setWallThickness(top.id, 200)).toBe(true);
    expect(innerSize(roomId())).toMatchObject({ w: 4000, d: 3500, minX: 50, minY: 50 });
    // The centre line moved outward by 50 and the side walls became 50 mm longer.
    expect(posOf(topWall().startNodeId).y).toBe(-50);
    expect(posOf(topWall().endNodeId).y).toBe(-50);
    const sides = wallsWhere((a, b) => a.x === b.x);
    for (const w of sides) {
      const a = posOf(w.startNodeId);
      const b = posOf(w.endNodeId);
      expect(Math.abs(b.y - a.y)).toBe(3600 + 50);
    }
    expect(store().history.entries.at(-1)!.label).toBe('Change wall thickness');
  });

  it('shrinks the room when the wall grows on both sides (the centre stays)', () => {
    drawRect(4100, 3600);
    const top = topWall();
    expect(setWallGrow(top.id, 'both')).toBe(true);
    expect(setWallThickness(top.id, 200)).toBe(true);
    expect(innerSize(roomId())).toMatchObject({ w: 4000, d: 3450 });
    expect(posOf(topWall().startNodeId).y).toBe(0);
  });

  it('grows a shared wall towards one room, and undo restores everything', () => {
    drawRect(4000, 3000);
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3000 }, 100);
    const before = snapshot();
    const { a, b } = sideRooms();
    const bBefore = innerSize(b);
    const shared = walls().find((w) => roomsOfWall(store().project, w.id).length === 2)!;
    // Wall runs +y, so its right face looks towards -x, which is room A.
    expect(growSideOf(shared, store().derived.roomSides.get(shared.id))).toBe('both');
    expect(setWallGrow(shared.id, 'right')).toBe(true);
    const aBefore = innerSize(a);
    expect(setWallThickness(shared.id, 200)).toBe(true);
    expect(innerSize(a).w).toBe(aBefore.w - 100);
    expect(innerSize(a).minX).toBe(aBefore.minX);
    expect(innerSize(b)).toEqual(bBefore);
    expect(store().undo()).toBe(true);
    expect(store().undo()).toBe(true);
    expect(store().project).toEqual(before.project);
    expect(innerSize(b)).toEqual(bBefore);
  });

  it('thickens a whole outer line spanning two rooms and keeps the faces flush', () => {
    drawRect(4000, 3000);
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3000 }, 100);
    const sizes = Object.keys(store().project.rooms).map((r) => [r, innerSize(r)] as const);
    const [am, mb] = topWalls().sort((p, q) => posOf(p.startNodeId).x - posOf(q.startNodeId).x) as [
      Wall2,
      Wall2,
    ];
    expect(setWallThickness(am.id, 200)).toBe(true);
    expect(store().project.walls[am.id]!.thickness).toBe(200);
    expect(store().project.walls[mb.id]!.thickness).toBe(200);
    for (const [r, size] of sizes) expect(innerSize(r)).toEqual(size);
    const ys = (id: Id) => store().derived.footprints[id]!.map((p) => p.y);
    for (const id of [am.id, mb.id]) {
      expect(Math.min(...ys(id))).toBe(-150);
      expect(Math.max(...ys(id))).toBe(50);
    }
    expect(store().undo()).toBe(true);
    expect(store().project.walls[mb.id]!.thickness).toBe(100);
  });

  it('refuses a change that would leave a wall on the line under 20 mm', () => {
    drawRect(4000, 3000);
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3000 }, 100);
    const [am, mb] = topWalls().sort((p, q) => posOf(p.startNodeId).x - posOf(q.startNodeId).x) as [
      Wall2,
      Wall2,
    ];
    setWallGrow(mb.id, 'both');
    setWallThickness(mb.id, 40);
    const before = snapshot();
    useUiStore.setState({ message: '' });
    expect(setWallThickness(am.id, 20)).toBe(false);
    expect(useUiStore.getState().message).toMatch(/at least 20/);
    expect(store().project).toBe(before.project);
    expect(store().history.entries).toHaveLength(before.entries);
  });

  it('refuses a move that fails validation and changes nothing', () => {
    drawRect(4000, 3000);
    // A short stub hangs from the top wall; growing inward would push the wall through its end.
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 30 }, 100);
    const top = topWalls()[0]!;
    setWallGrow(top.id, 'right');
    const before = snapshot();
    useUiStore.setState({ message: '' });
    expect(setWallThickness(top.id, 300)).toBe(false);
    expect(useUiStore.getState().message).not.toBe('');
    expect(store().project).toBe(before.project);
    expect(store().history.entries).toHaveLength(before.entries);
  });

  it('does nothing when the thickness is unchanged', () => {
    drawRect(4000, 3000);
    const before = snapshot();
    expect(setWallThickness(topWall().id, 100)).toBe(false);
    expect(store().history.entries).toHaveLength(before.entries);
  });

  it('keeps a door on a side wall at the same place in the plan', () => {
    drawRect(4100, 3600);
    const side = wallsWhere((a, b) => a.x === b.x && a.x > 0)[0]!;
    const id = addOpening(side.id, 1500, 'swingDoor', 'left')!;
    const centre = () => {
      const p = store().project;
      const o = p.openings[id]!;
      const w = p.walls[o.wallId]!;
      const a = p.nodes[w.startNodeId]!.pos;
      const b = p.nodes[w.endNodeId]!.pos;
      const u = o.offset + o.width / 2;
      return { x: a.x + Math.sign(b.x - a.x) * u, y: a.y + Math.sign(b.y - a.y) * u };
    };
    const before = centre();
    expect(setWallThickness(topWall().id, 200)).toBe(true);
    expect(centre()).toEqual(before);
  });

  it('stores the grow side and removes it again with null', () => {
    drawRect(4000, 3000);
    const id = topWall().id;
    expect('grow' in store().project.walls[id]!).toBe(false);
    expect(setWallGrow(id, 'left')).toBe(true);
    expect(store().project.walls[id]!.grow).toBe('left');
    expect(store().history.entries.at(-1)!.label).toBe('Change wall grow side');
    expect(setWallGrow(id, null)).toBe(true);
    expect('grow' in store().project.walls[id]!).toBe(false);
    expect(Object.keys(store().project.walls[id]!)).not.toContain('grow');
  });

  describe('a line shared with another room', () => {
    const lineWalls = (y: number) => wallsWhere((p, q) => p.y === y && q.y === y);
    const westmost = (ws: Wall2[]) =>
      ws.find((w) => Math.min(posOf(w.startNodeId).x, posOf(w.endNodeId).x) === 0)!;
    const downSide = (w: Wall2) =>
      posOf(w.endNodeId).x > posOf(w.startNodeId).x ? 'right' : 'left';
    const nameRooms = () => {
      const rooms = Object.values(store().project.rooms);
      const a = rooms.find((r) => innerSize(r.id).minY < 1000)!;
      renameRoom(a.id, 'Alpha');
      renameRoom(rooms.find((r) => r.id !== a.id)!.id, 'Bravo');
    };
    /** A's bottom line is outer for A on the left and shared A|B on the right. */
    const partlyShared = () => {
      drawRect(4000, 3000);
      drawWall({ x: 2000, y: 3000 }, { x: 2000, y: 6000 }, 100);
      drawWall({ x: 2000, y: 6000 }, { x: 4000, y: 6000 }, 100);
      drawWall({ x: 4000, y: 6000 }, { x: 4000, y: 3000 }, 100);
      nameRooms();
      const bottom = lineWalls(3000);
      const outer = westmost(bottom);
      return { outer, shared: bottom.find((w) => w.id !== outer.id)! };
    };

    it('refuses Outside on the partly shared line and changes nothing', () => {
      const { outer } = partlyShared();
      const before = snapshot();
      useUiStore.setState({ message: '' });
      expect(setWallThickness(outer.id, 200)).toBe(false);
      // The shared wall has Alpha above it, so growing up is blocked as well.
      expect(useUiStore.getState().message).toBe(
        'This wall line also borders Bravo on that side. Choose Both sides.',
      );
      expect(store().project).toBe(before.project);
      expect(store().history.entries).toHaveLength(before.entries);
    });

    it('offers the other side only when it passes', () => {
      // Two rooms that touch at a corner: A above the left half, B below the right half.
      drawRect(2000, 3000);
      drawRect(2000, 3000, 2000, 3000);
      nameRooms();
      const outer = westmost(lineWalls(3000));
      const before = snapshot();
      useUiStore.setState({ message: '' });
      expect(setWallThickness(outer.id, 200)).toBe(false);
      expect(useUiStore.getState().message).toBe(
        'This wall line also borders Bravo on that side. Choose Both sides or the other side.',
      );
      expect(store().project).toBe(before.project);
      // The other side (up) passes.
      setWallGrow(outer.id, downSide(outer) === 'left' ? 'right' : 'left');
      expect(setWallThickness(outer.id, 200)).toBe(true);
    });

    it('allows it when the neighbour already grows that way', () => {
      const { outer, shared } = partlyShared();
      setWallGrow(shared.id, downSide(shared));
      expect(setWallThickness(outer.id, 200)).toBe(true);
      expect(store().project.walls[shared.id]!.thickness).toBe(200);
    });
  });

  it('restores the automatic default with a null grow side', () => {
    drawRect(4100, 3600);
    const top = topWall();
    setWallGrow(top.id, 'both');
    setWallGrow(top.id, null);
    expect(setWallThickness(top.id, 200)).toBe(true);
    // Automatic is Outside for an outer wall: the inner size is unchanged.
    expect(innerSize(roomId())).toMatchObject({ w: 4000, d: 3500 });
  });

  it('copies the grow side onto the tail when a wall is split', () => {
    drawRect(4000, 3000);
    const id = topWall().id;
    setWallGrow(id, 'right');
    drawWall({ x: 2000, y: 0 }, { x: 2000, y: 3000 }, 100);
    const tops = topWalls();
    expect(tops).toHaveLength(2);
    for (const w of tops) expect(w.grow).toBe('right');
  });

  it('does not dirty any geometry for a grow side change', () => {
    drawRect(4000, 3000);
    const before = store().project;
    const id = topWall().id;
    setWallGrow(id, 'left');
    const entry = store().history.entries.at(-1)!;
    const dirty = computeDirty(before, store().project, entry.patches);
    expect(dirty.walls.size).toBe(0);
    expect(dirty.level).toBe(false);
  });

  it('flags only the swing meshes for a door change, and nothing of the sort for a window', () => {
    drawRect(4000, 3000);
    const wall = topWall().id;
    let before = store().project;
    const door = addOpening(wall, 1500, 'swingDoor', 'left')!;
    let dirty = computeDirty(before, store().project, store().history.entries.at(-1)!.patches);
    expect(dirty.walls.has(wall)).toBe(true);
    expect(dirty.swings).toBe(true);
    expect(dirty.level).toBe(false);
    before = store().project;
    updateOpening(door, { hinge: 'right' });
    dirty = computeDirty(before, store().project, store().history.entries.at(-1)!.patches);
    expect(dirty.swings).toBe(true);
    expect(dirty.level).toBe(false);
    before = store().project;
    addOpening(wall, 3000, 'casementWindow', 'left');
    dirty = computeDirty(before, store().project, store().history.entries.at(-1)!.patches);
    expect(dirty.walls.has(wall)).toBe(true);
    expect(dirty.swings).toBe(false);
    expect(dirty.level).toBe(false);
  });

  it('flags the swing meshes when a wall that hosts a door moves', () => {
    drawRect(4000, 3000);
    const wall = topWall().id;
    addOpening(wall, 1500, 'swingDoor', 'left');
    const before = store().project;
    setWallThickness(wall, 200);
    const dirty = computeDirty(before, store().project, store().history.entries.at(-1)!.patches);
    expect(dirty.level).toBe(true);
    expect(dirty.swings).toBe(true);
  });

  it('covers swings in a full rebuild', () => {
    expect(allDirty().swings).toBe(true);
    expect(emptyDirty().swings).toBe(false);
  });

  it('does not dirty geometry when the grow side is removed, but does for a faces change', () => {
    drawRect(4000, 3000);
    const id = topWall().id;
    setWallGrow(id, 'left');
    let before = store().project;
    setWallGrow(id, null);
    let dirty = computeDirty(before, store().project, store().history.entries.at(-1)!.patches);
    expect(dirty.walls.size).toBe(0);
    expect(dirty.level).toBe(false);
    before = store().project;
    store().commit(
      'Faces',
      (d) => void (d.walls[id]!.faces.left.skirting = { height: 90, depth: 10 }),
    );
    dirty = computeDirty(before, store().project, store().history.entries.at(-1)!.patches);
    expect(dirty.walls.has(id)).toBe(true);
  });

  it('dirties every moved wall and its neighbours for a one-sided thickness change', () => {
    drawRect(4000, 3000);
    const before = store().project;
    setWallThickness(topWall().id, 200);
    const entry = store().history.entries.at(-1)!;
    const dirty = computeDirty(before, store().project, entry.patches);
    // The moved top wall and the two side walls that follow its corners; the far wall is untouched.
    const moved = Object.values(store().project.walls).filter((w) => {
      const y =
        store().project.nodes[w.startNodeId]!.pos.y + store().project.nodes[w.endNodeId]!.pos.y;
      return y !== 6000;
    });
    expect([...dirty.walls].sort()).toEqual(moved.map((w) => w.id).sort());
    expect(dirty.walls.size).toBe(3);
    expect(dirty.level).toBe(true);
  });
});

describe('openings when walls move', () => {
  /** Where an opening's centre sits in the plan, and whether it lies inside its wall. */
  function placed(id: string) {
    const p = store().project;
    const o = p.openings[id]!;
    const w = p.walls[o.wallId]!;
    const a = p.nodes[w.startNodeId]!.pos;
    const b = p.nodes[w.endNodeId]!.pos;
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const u = o.offset + o.width / 2;
    const dir = { x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) };
    return {
      inside: o.offset >= 0 && o.offset + o.width <= length,
      centre: { x: a.x + dir.x * u, y: a.y + dir.y * u },
    };
  }
  const topWall = () =>
    Object.values(store().project.walls).find((w) => {
      const a = store().project.nodes[w.startNodeId]!.pos;
      const b = store().project.nodes[w.endNodeId]!.pos;
      return a.y === 0 && b.y === 0;
    })!;

  it('removes an opening that no longer fits when the wall is shortened', () => {
    drawRect(4100, 3600);
    const wall = topWall();
    const door = addOpening(wall.id, 3600, 'swingDoor', 'left')!;
    const centre = placed(door).centre;
    const room = Object.values(store().project.rooms)[0]!;
    expect(setWallInnerLength(wall.id, room.id, 2100)).toBe(true);
    for (const id of Object.keys(store().project.openings)) expect(placed(id).inside).toBe(true);
    const survivor = store().project.openings[door];
    if (survivor) expect(placed(door).centre).toEqual(centre);
  });

  it('keeps openings inside their walls and in place when a start node moves', () => {
    drawRect(4100, 3600);
    const wall = topWall();
    const door = addOpening(wall.id, 3600, 'swingDoor', 'left')!;
    const window = addOpening(wall.id, 1000, 'fixedWindow', 'left')!;
    const before = { door: placed(door).centre, window: placed(window).centre };
    const left = Object.values(store().project.walls).find((w) => {
      const a = store().project.nodes[w.startNodeId]!.pos;
      const b = store().project.nodes[w.endNodeId]!.pos;
      return a.x === 0 && b.x === 0;
    })!;
    expect(moveWall(left.id, 300)).toBe(true);
    for (const id of Object.keys(store().project.openings)) expect(placed(id).inside).toBe(true);
    expect(store().project.openings[door]).toBeDefined();
    expect(placed(door).centre).toEqual(before.door);
    expect(placed(window).centre).toEqual(before.window);
  });

  it('drops an opening that a moved wall no longer reaches', () => {
    drawRect(4100, 3600);
    const wall = topWall();
    const window = addOpening(wall.id, 400, 'fixedWindow', 'left')!;
    const left = Object.values(store().project.walls).find((w) => {
      const a = store().project.nodes[w.startNodeId]!.pos;
      const b = store().project.nodes[w.endNodeId]!.pos;
      return a.x === 0 && b.x === 0;
    })!;
    expect(moveWall(left.id, 1000)).toBe(true);
    expect(store().project.openings[window]).toBeUndefined();
  });

  it('commits the opening changes together with the move', () => {
    drawRect(4100, 3600);
    const wall = topWall();
    const door = addOpening(wall.id, 3600, 'swingDoor', 'left')!;
    const room = Object.values(store().project.rooms)[0]!;
    const entries = store().history.lastSeq;
    setWallInnerLength(wall.id, room.id, 2100);
    expect(store().history.lastSeq).toBe(entries + 1);
    store().undo();
    expect(placed(door).inside).toBe(true);
    expect(store().project.openings[door]).toBeDefined();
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

describe('opening kind changes', () => {
  const topWall = () => {
    drawRect(4100, 3600);
    const room = Object.values(store().project.rooms)[0]!;
    return room.wallIds.find((w) => {
      const wall = store().project.walls[w]!;
      const a = store().project.nodes[wall.startNodeId]!.pos;
      const b = store().project.nodes[wall.endNodeId]!.pos;
      return a.y === 0 && b.y === 0;
    })!;
  };

  it('gives a window turned into a swing door the default swing and hinge', () => {
    const id = addOpening(topWall(), 2000, 'fixedWindow', 'left')!;
    expect(store().project.openings[id]).not.toHaveProperty('swing');
    expect(updateOpening(id, { kind: 'swingDoor' })).toBe(true);
    const o = store().project.openings[id]!;
    expect(o.swing).toBe('in');
    expect(o.hinge).toBe('left');
  });

  it('keeps an explicit swing and hinge when the kind changes to a swing door', () => {
    const id = addOpening(topWall(), 2000, 'fixedWindow', 'left')!;
    updateOpening(id, { kind: 'swingDoor', swing: 'out', hinge: 'right' });
    const o = store().project.openings[id]!;
    expect(o.swing).toBe('out');
    expect(o.hinge).toBe('right');
  });

  it('keeps swing and hinge when a swing door becomes a casement window', () => {
    const id = addOpening(topWall(), 2000, 'swingDoor', 'right')!;
    expect(store().project.openings[id]!.swing).toBe('out');
    expect(updateOpening(id, { kind: 'casementWindow' })).toBe(true);
    const o = store().project.openings[id]!;
    expect(o.swing).toBe('out');
    expect(o.hinge).toBe('left');
  });

  it('removes swing and hinge when a swing door becomes a fixed window', () => {
    const id = addOpening(topWall(), 2000, 'swingDoor', 'right')!;
    expect(updateOpening(id, { kind: 'fixedWindow' })).toBe(true);
    const o = store().project.openings[id]!;
    expect('swing' in o).toBe(false);
    expect('hinge' in o).toBe(false);
  });

  /** The optional keys an opening carries, sorted. */
  const extras = (id: string) =>
    Object.keys(store().project.openings[id]!)
      .filter((k) =>
        ['swing', 'hinge', 'activeLeaf', 'leafSplit', 'panels', 'fixedPanel'].includes(k),
      )
      .sort();

  it('adds each kind with exactly the keys it uses', () => {
    const wall = topWall();
    const want: Record<string, string[]> = {
      swingDoor: ['hinge', 'swing'],
      doubleDoor: ['activeLeaf', 'leafSplit', 'swing'],
      slidingDoor: ['fixedPanel', 'panels'],
      fixedWindow: [],
      casementWindow: ['hinge', 'swing'],
      slidingWindow: ['fixedPanel', 'panels'],
    };
    for (const [kind, keys] of Object.entries(want)) {
      const id = addOpening(wall, 2000, kind as never, 'left')!;
      expect(extras(id), kind).toEqual(keys);
    }
  });

  it('adds and removes the right keys on every kind change, never setting undefined', () => {
    const kinds = [
      'swingDoor',
      'doubleDoor',
      'slidingDoor',
      'fixedWindow',
      'casementWindow',
      'slidingWindow',
    ] as const;
    const wall = topWall();
    const id = addOpening(wall, 2000, 'swingDoor', 'left')!;
    for (const from of kinds) {
      for (const to of kinds) {
        updateOpening(id, { kind: from });
        updateOpening(id, { kind: to });
        const fresh = addOpening(wall, 2000, to, 'left')!;
        expect(extras(id), `${from} to ${to}`).toEqual(extras(fresh));
        for (const v of Object.values(store().project.openings[id]!)) expect(v).not.toBeUndefined();
      }
    }
  });

  it('gives a double door the default leaf split and active leaf', () => {
    const id = addOpening(topWall(), 2000, 'doubleDoor', 'left')!;
    const o = store().project.openings[id]!;
    expect(o.activeLeaf).toBe('left');
    expect(o.leafSplit).toBe(50);
  });

  it('gives a sliding door 2 panels and no fixed panel, and keeps edits', () => {
    const id = addOpening(topWall(), 2000, 'slidingDoor', 'left')!;
    const o = store().project.openings[id]!;
    expect(o.panels).toBe(2);
    expect(o.fixedPanel).toBe('none');
    expect(updateOpening(id, { panels: 3, fixedPanel: 'right' })).toBe(true);
    updateOpening(id, { kind: 'slidingWindow' });
    expect(store().project.openings[id]!.panels).toBe(3);
    expect(store().project.openings[id]!.fixedPanel).toBe('right');
  });

  it('rejects a leaf split outside 50 to 80 and panels outside 2 to 4', () => {
    const id = addOpening(topWall(), 2000, 'doubleDoor', 'left')!;
    expect(updateOpening(id, { leafSplit: 49 })).toBe(false);
    expect(updateOpening(id, { leafSplit: 81 })).toBe(false);
    expect(updateOpening(id, { leafSplit: 62.5 })).toBe(false);
    expect(store().project.openings[id]!.leafSplit).toBe(50);
    expect(updateOpening(id, { leafSplit: 80 })).toBe(true);
    const s = addOpening(topWall(), 2000, 'slidingDoor', 'left');
    expect(s).not.toBeNull();
    expect(updateOpening(s!, { panels: 5 as never })).toBe(false);
  });

  it('sets a window opacity in one undoable commit, and deletes the field at 0', () => {
    const id = addOpening(topWall(), 2000, 'fixedWindow', 'left')!;
    expect(store().project.openings[id]).not.toHaveProperty('opacity');
    const seq = store().history.lastSeq;
    expect(updateOpening(id, { opacity: 40 })).toBe(true);
    expect(store().project.openings[id]!.opacity).toBe(40);
    expect(store().history.lastSeq).toBe(seq + 1);
    expect(store().history.entries.at(-1)?.label).toBe('Edit opening');
    expect(store().undo()).toBe(true);
    expect(store().project.openings[id]).not.toHaveProperty('opacity');
    expect(store().redo()).toBe(true);
    expect(store().project.openings[id]!.opacity).toBe(40);
    expect(updateOpening(id, { opacity: 0 })).toBe(true);
    expect('opacity' in store().project.openings[id]!).toBe(false);
    expect(updateOpening(id, { opacity: 100 })).toBe(true);
    expect(store().project.openings[id]!.opacity).toBe(100);
  });

  it('rejects an opacity that is not a whole number from 0 to 100, or on a door', () => {
    const id = addOpening(topWall(), 2000, 'casementWindow', 'left')!;
    for (const bad of [-1, 101, 12.5, Number.NaN]) {
      expect(updateOpening(id, { opacity: bad }), String(bad)).toBe(false);
    }
    expect(store().project.openings[id]).not.toHaveProperty('opacity');
    const door = addOpening(topWall(), 500, 'swingDoor', 'left')!;
    expect(updateOpening(door, { opacity: 20 })).toBe(false);
    expect(store().project.openings[door]).not.toHaveProperty('opacity');
  });

  it('keeps the opacity between window kinds and deletes it for a door', () => {
    const id = addOpening(topWall(), 2000, 'fixedWindow', 'left')!;
    updateOpening(id, { opacity: 60 });
    expect(updateOpening(id, { kind: 'slidingWindow' })).toBe(true);
    expect(store().project.openings[id]!.opacity).toBe(60);
    expect(updateOpening(id, { kind: 'swingDoor' })).toBe(true);
    expect('opacity' in store().project.openings[id]!).toBe(false);
    expect(updateOpening(id, { kind: 'fixedWindow' })).toBe(true);
    expect('opacity' in store().project.openings[id]!).toBe(false);
  });

  it('leaves the swing alone when other fields change', () => {
    const id = addOpening(topWall(), 2000, 'swingDoor', 'right')!;
    updateOpening(id, { width: 800 });
    expect(store().project.openings[id]!.swing).toBe('out');
  });
});

describe('opening gaps', () => {
  const setup = () => {
    drawRect(4100, 3600);
    const room = Object.values(store().project.rooms)[0]!;
    const top = room.wallIds.find((w) => {
      const wall = store().project.walls[w]!;
      const a = store().project.nodes[wall.startNodeId]!.pos;
      const b = store().project.nodes[wall.endNodeId]!.pos;
      return a.y === 0 && b.y === 0;
    })!;
    return { top, id: addOpening(top, 2000, 'swingDoor', 'left')! };
  };

  it('moves the opening with the start gap, keeping the width, in one commit', () => {
    const { id } = setup();
    const seq = store().history.lastSeq;
    expect(setOpeningGap(id, 'start', 300)).toBe(true);
    const o = store().project.openings[id]!;
    // the wall's inner face is 50 mm in from the node
    expect(o.offset).toBe(350);
    expect(o.width).toBe(900);
    expect(store().history.lastSeq).toBe(seq + 1);
    store().undo();
    expect(store().project.openings[id]!.offset).toBe(1550);
  });

  it('moves the opening with the end gap', () => {
    const { id } = setup();
    expect(setOpeningGap(id, 'end', 200)).toBe(true);
    expect(store().project.openings[id]!.offset).toBe(4050 - 200 - 900);
  });

  it('refuses a gap that pushes the opening past a face, with a message', () => {
    const { id } = setup();
    const before = store().project.openings[id]!.offset;
    const seq = store().history.lastSeq;
    expect(setOpeningGap(id, 'start', -10)).toBe(false);
    expect(useUiStore.getState().message).toMatch(/wall face|wall end/);
    expect(setOpeningGap(id, 'start', 3500)).toBe(false);
    expect(setOpeningGap(id, 'end', 3500)).toBe(false);
    expect(store().project.openings[id]!.offset).toBe(before);
    expect(store().history.lastSeq).toBe(seq);
  });

  it('measures to a T wall that splits the host wall', () => {
    const { id } = setup();
    drawWall({ x: 2500, y: 0 }, { x: 2500, y: 3600 }, 160);
    const o = store().project.openings[id]!;
    const wall = store().project.walls[o.wallId]!;
    const a = store().project.nodes[wall.startNodeId]!.pos;
    const b = store().project.nodes[wall.endNodeId]!.pos;
    const gaps = gapsOf(store().project, o.wallId, o.offset, o.width)!;
    // the opening sits in the piece left of the stem: its end face is the stem's face
    expect(Math.max(a.x, b.x)).toBe(2500);
    expect(gaps.rightGap).toBe(2500 - 80 - (o.offset + o.width));
    expect(setOpeningGap(id, 'end', 100)).toBe(true);
    expect(store().project.openings[id]!.offset + 900 + 100).toBe(2420);
    expect(setOpeningGap(id, 'end', -1)).toBe(false);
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

  it('cuts a section drawn inside another out of it and steps the ceiling around it', () => {
    drawRect(4100, 3600);
    expect(addCeilingRect({ x: 1000, y: 1000 }, { x: 3000, y: 2500 }, 2400)).toBe(true);
    const sections = Object.values(store().project.ceilings).map((c) => ({
      id: c.id,
      polygon: c.polygon,
      height: c.shape.kind === 'flat' ? c.shape.height : 0,
    }));
    const polys = sections.map((c) => c.polygon);
    expect(totalArea(polys)).toBe(4000 * 3500);
    expect(overlapArea(polys)).toBe(0);
    expect(coverageGaps([rectPoly(50, 50, 4050, 3550)], polys)).toEqual([]);
    const steps = bulkheads(sections, []);
    expect(steps.reduce((s, b) => s + Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y), 0)).toBe(
      2 * (2000 + 1500),
    );
  });

  it('refuses tiny sections', () => {
    expect(addCeilingRect({ x: 0, y: 0 }, { x: 10, y: 10 }, 2400)).toBe(false);
  });

  it('rejects a ceiling height outside 150 to 600 cm with the same message', () => {
    drawRect(4100, 3600);
    const id = Object.keys(store().project.ceilings)[0]!;
    const message = 'Ceiling height must be between 150 cm and 600 cm';
    expect(setCeilingHeight(id, 1000)).toBe(false);
    expect(useUiStore.getState().message).toBe(message);
    useUiStore.getState().setMessage('');
    expect(setCeilingHeight(id, 6500)).toBe(false);
    expect(useUiStore.getState().message).toBe(message);
    expect(setCeilingHeight(id, 1500)).toBe(true);
    expect(setCeilingHeight(id, 6000)).toBe(true);
  });

  it('keeps the new-section height when a value outside the range is rejected', () => {
    useUiStore.getState().setCeilingHeight(3000);
    expect(useUiStore.getState().ceilingHeight).toBe(3000);
    useUiStore.getState().setMessage('');
    useUiStore.getState().setCeilingHeight(1000);
    expect(useUiStore.getState().ceilingHeight).toBe(3000);
    expect(useUiStore.getState().message).toBe('Ceiling height must be between 150 cm and 600 cm');
    useUiStore.getState().setMessage('');
    useUiStore.getState().setCeilingHeight(7000);
    expect(useUiStore.getState().ceilingHeight).toBe(3000);
    useUiStore.getState().setCeilingHeight(1500);
    expect(useUiStore.getState().ceilingHeight).toBe(1500);
    useUiStore.getState().setCeilingHeight(2400);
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

describe('mergeJournal', () => {
  const entry = (seq: number) => ({ seq }) as never;
  it('takes the lowest truncation point and drops older rows beyond it', () => {
    const merged = mergeJournal(
      { puts: [entry(5), entry(6), entry(7)], deleteAfter: 6 },
      { puts: [entry(5)], deleteAfter: 4 },
    );
    expect(merged.deleteAfter).toBe(4);
    expect(merged.puts.map((p) => p.seq)).toEqual([5]);
  });
  it('keeps a truncation point that only one side recorded', () => {
    expect(mergeJournal({ puts: [], deleteAfter: 3 }, { puts: [], deleteAfter: null })).toEqual({
      puts: [],
      deleteAfter: 3,
    });
    expect(mergeJournal({ puts: [], deleteAfter: null }, { puts: [], deleteAfter: 2 })).toEqual({
      puts: [],
      deleteAfter: 2,
    });
  });
});

describe('wall snap index', () => {
  it('is rebuilt when walls change and reused for unrelated edits', () => {
    drawRect(4100, 3600);
    const built = store().derived.wallSnap;
    const builtGraph = built.graph;
    expect(Object.keys(built.graph.walls)).toHaveLength(4);

    const wall = Object.values(store().project.walls)[0]!;
    addOpening(wall.id, 2000, 'swingDoor', 'left');
    expect(store().derived.wallSnap).toBe(built);
    addCeilingRect({ x: 0, y: 0 }, { x: 2000, y: 2000 }, 2400);
    expect(store().derived.wallSnap).toBe(built);

    drawWall({ x: 2050, y: 0 }, { x: 2050, y: 3600 }, 100);
    const rebuilt = store().derived.wallSnap;
    // Updated in place for the changed walls: same instance, new graph.
    expect(rebuilt.graph).not.toBe(builtGraph);
    expect(Object.keys(rebuilt.graph.walls)).toHaveLength(7);

    store().undo();
    expect(Object.keys(store().derived.wallSnap.graph.walls)).toHaveLength(4);
    store().redo();
    expect(Object.keys(store().derived.wallSnap.graph.walls)).toHaveLength(7);
  });

  const sorted = <T>(v: Iterable<T>) => [...v].sort();
  const sameAsFullBuild = () => {
    const have = store().derived.wallSnap;
    const want = buildWallSnapIndex(have.graph);
    expect(have.xs).toEqual(want.xs);
    expect(have.ys).toEqual(want.ys);
    expect(sorted(have.xSpan.entries())).toEqual(sorted(want.xSpan.entries()));
    expect(sorted(have.ySpan.entries())).toEqual(sorted(want.ySpan.entries()));
    expect(sorted(have.nodes.query({ minX: -9e3, minY: -9e3, maxX: 9e3, maxY: 9e3 }))).toEqual(
      sorted(want.nodes.query({ minX: -9e3, minY: -9e3, maxX: 9e3, maxY: 9e3 })),
    );
    const everyWall = { minX: -9e3, minY: -9e3, maxX: 9e3, maxY: 9e3 };
    for (const id of want.walls.query(everyWall)) {
      expect(have.walls.get(id)).toEqual(want.walls.get(id));
      expect(have.midpoints.get(id)).toEqual(want.midpoints.get(id));
    }
    expect(have.walls.size).toBe(want.walls.size);
  };

  it('keeps the same index instance for thickness and trim changes', () => {
    drawRect(4100, 3600);
    const built = store().derived.wallSnap;
    const wall = Object.values(store().project.walls)[0]!;
    expect(setWallThickness(wall.id, 160)).toBe(true);
    expect(store().derived.wallSnap).toBe(built);
    expect(built.graph.walls[wall.id]!.thickness).toBe(160);
    expect(setWallTrim(wall.id, 'left', 'skirting', null)).toBe(true);
    expect(store().derived.wallSnap).toBe(built);
    sameAsFullBuild();
  });

  it('matches a full build after node moves, undo and redo', () => {
    drawRect(4100, 3600);
    const wall = Object.values(store().project.walls)[0]!;
    expect(moveWall(wall.id, 300)).toBe(true);
    sameAsFullBuild();
    store().undo();
    sameAsFullBuild();
    store().redo();
    sameAsFullBuild();
    deleteWalls([wall.id]);
    sameAsFullBuild();
    store().undo();
    sameAsFullBuild();
  });

  it('is rebuilt when a project loads', () => {
    drawRect(4100, 3600);
    const loaded = store().project;
    store().loadProject(createEmptyProject('Other'));
    expect(Object.keys(store().derived.wallSnap.graph.nodes)).toHaveLength(0);
    store().loadProject(loaded);
    expect(Object.keys(store().derived.wallSnap.graph.nodes)).toHaveLength(4);
  });
});

describe('renameRoom guards', () => {
  const setup = () => {
    drawRect(4100, 3600);
    return Object.keys(store().project.rooms)[0]!;
  };

  it('renames, trims, and commits once', () => {
    const id = setup();
    const seq = store().history.lastSeq;
    expect(renameRoom(id, '  Kitchen  ')).toBe(true);
    expect(store().project.rooms[id]!.name).toBe('Kitchen');
    expect(store().history.lastSeq).toBe(seq + 1);
    store().undo();
    expect(store().project.rooms[id]!.name).toBe('Room 1');
  });

  it('makes no commit when the trimmed name is unchanged', () => {
    const id = setup();
    renameRoom(id, 'Kitchen');
    const seq = store().history.lastSeq;
    expect(renameRoom(id, ' Kitchen ')).toBe(false);
    expect(store().history.lastSeq).toBe(seq);
  });

  it('refuses an empty or blank name with a plain message', () => {
    const id = setup();
    const seq = store().history.lastSeq;
    expect(renameRoom(id, '')).toBe(false);
    expect(useUiStore.getState().message).toBe('A room needs a name');
    useUiStore.setState({ message: '' });
    expect(renameRoom(id, '   ')).toBe(false);
    expect(useUiStore.getState().message).toBe('A room needs a name');
    expect(store().project.rooms[id]!.name).toBe('Room 1');
    expect(store().history.lastSeq).toBe(seq);
  });

  it('refuses an unknown room id with a plain message', () => {
    setup();
    const seq = store().history.lastSeq;
    expect(renameRoom('nope', 'Kitchen')).toBe(false);
    expect(useUiStore.getState().message).toBe('That room no longer exists');
    expect(store().history.lastSeq).toBe(seq);
  });
});

describe('room ceiling height', () => {
  /** A 8000 x 3000 shell cut by a divider at x=4000: room A inner 50..3950, room B 4050..7950. */
  const twoRooms = () => {
    drawRect(8000, 3000);
    drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
    const rooms = Object.values(store().project.rooms);
    const inner = (id: string) => store().derived.rooms[id]!.inner;
    const a = rooms.find((r) => Math.min(...inner(r.id).map((p) => p.x)) < 1000)!.id;
    const b = rooms.find((r) => r.id !== a)!.id;
    return { a, b };
  };
  const heightAt = (x: number, y: number): number[] =>
    Object.values(store().project.ceilings)
      .filter((c) => pointInPoly(c.polygon, x, y) && c.shape.kind === 'flat')
      .map((c) => (c.shape as { height: number }).height);

  it('uses the height that covers the largest area inside the room', () => {
    const { a } = twoRooms();
    const inner = store().derived.rooms[a]!.inner;
    expect(roomBaseHeight(store().project.ceilings, inner)).toBe(2700);
    // a 2200 step over most of the room becomes the base
    addCeilingRect({ x: 50, y: 50 }, { x: 3000, y: 2950 }, 2200);
    expect(roomBaseHeight(store().project.ceilings, inner)).toBe(2200);
  });

  it('changes a section that spans two rooms only inside the selected room, and keeps a step', () => {
    const { a, b } = twoRooms();
    addCeilingRect({ x: 50, y: 50 }, { x: 1050, y: 2950 }, 2200);
    // widen the remaining 2700 section so that it also covers all of room B (no structural commit)
    const base = Object.values(store().project.ceilings).find(
      (c) =>
        c.shape.kind === 'flat' && c.shape.height === 2700 && pointInPoly(c.polygon, 2000, 1500),
    )!;
    const other = Object.values(store().project.ceilings).find((c) =>
      pointInPoly(c.polygon, 6000, 1500),
    )!;
    store().commit('widen', (d) => {
      d.ceilings[base.id]!.polygon = rectPoly(1050, 50, 7950, 2950);
      delete d.ceilings[other.id];
    });
    expect(heightAt(6000, 1500)).toEqual([2700]);

    const seq = store().history.lastSeq;
    expect(setRoomCeilingHeight(a, 2400)).toBe(true);
    expect(store().history.lastSeq).toBe(seq + 1);
    expect(heightAt(2000, 1500)).toEqual([2400]);
    expect(heightAt(3900, 100)).toEqual([2400]);
    expect(heightAt(500, 1500)).toEqual([2200]);
    expect(heightAt(6000, 1500)).toEqual([2700]);
    expect(heightAt(7900, 2900)).toEqual([2700]);
    const roomB = store().derived.rooms[b]!.inner;
    expect(roomBaseHeight(store().project.ceilings, roomB)).toBe(2700);
    expect(overlapArea(Object.values(store().project.ceilings).map((c) => c.polygon))).toBe(0);
    store().undo();
    expect(heightAt(2000, 1500)).toEqual([2700]);
  });

  it('changes a whole base section in place, and only the base height', () => {
    const { a } = twoRooms();
    addCeilingRect({ x: 50, y: 50 }, { x: 1050, y: 2950 }, 2200);
    const ids = Object.keys(store().project.ceilings).sort();
    expect(setRoomCeilingHeight(a, 3000)).toBe(true);
    expect(Object.keys(store().project.ceilings).sort()).toEqual(ids);
    expect(heightAt(2000, 1500)).toEqual([3000]);
    expect(heightAt(500, 1500)).toEqual([2200]);
    expect(heightAt(6000, 1500)).toEqual([2700]);
  });

  it('validates the height and the room, and makes no commit for the same height', () => {
    const { a } = twoRooms();
    const seq = store().history.lastSeq;
    expect(setRoomCeilingHeight(a, 1000)).toBe(false);
    expect(useUiStore.getState().message).toMatch(/between/);
    expect(setRoomCeilingHeight(a, 7000)).toBe(false);
    expect(setRoomCeilingHeight('nope', 2400)).toBe(false);
    expect(setRoomCeilingHeight(a, 2700)).toBe(false);
    expect(store().history.lastSeq).toBe(seq);
  });

  it('lists the sections that overlap a room in reading order', () => {
    const { a } = twoRooms();
    addCeilingRect({ x: 2000, y: 50 }, { x: 3000, y: 1000 }, 2200);
    addCeilingRect({ x: 50, y: 1500 }, { x: 1000, y: 2500 }, 2300);
    const inner = store().derived.rooms[a]!.inner;
    const rows = sectionsInRoom(store().project.ceilings, inner);
    const tops = rows.map((r) => [
      Math.min(...r.section.polygon.map((p) => p.y)),
      Math.min(...r.section.polygon.map((p) => p.x)),
    ]);
    expect(tops).toEqual([...tops].sort((p, q) => p[0]! - q[0]! || p[1]! - q[1]!));
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows.every((r) => r.area > 0)).toBe(true);
    // room B's sections are not listed for A
    expect(rows.every((r) => !pointInPoly(r.section.polygon, 6000, 1500))).toBe(true);
  });
});

describe('drawing a ceiling section scoped to a room', () => {
  const setup = () => {
    drawRect(8000, 3000);
    drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
    const rooms = Object.values(store().project.rooms);
    const a = rooms.find(
      (r) => Math.min(...store().derived.rooms[r.id]!.inner.map((p) => p.x)) < 1000,
    )!.id;
    useUiStore.setState({ ceilingScope: a });
    return a;
  };
  const sections = () => Object.values(store().project.ceilings);
  afterEach(() => useUiStore.setState({ ceilingScope: null }));

  it('clips a rectangle that crosses the wall to the room', () => {
    const a = setup();
    const before = sections().length;
    expect(addCeilingRect({ x: 3000, y: 500 }, { x: 5000, y: 2500 }, 2200)).toBe(true);
    const inner = store().derived.rooms[a]!.inner;
    const added = sections().filter((c) => c.shape.kind === 'flat' && c.shape.height === 2200);
    expect(added).toHaveLength(1);
    expect(added[0]!.polygon.every((p) => p.x >= 3000 && p.x <= 3950)).toBe(true);
    expect(totalArea(added.map((c) => c.polygon))).toBe(950 * 2000);
    expect(sections().length).toBeGreaterThan(before);
    expect(orthoIntersectionArea(added[0]!.polygon, inner)).toBe(950 * 2000);
    // room B still has its own 2700 section only
    expect(sections().filter((c) => pointInPoly(c.polygon, 6000, 1500))).toHaveLength(1);
    expect(overlapArea(sections().map((c) => c.polygon))).toBe(0);
  });

  it('refuses a rectangle outside the room, with a message and no commit', () => {
    setup();
    const seq = store().history.lastSeq;
    expect(addCeilingRect({ x: 5000, y: 500 }, { x: 7000, y: 2500 }, 2200)).toBe(false);
    expect(useUiStore.getState().message).toBe('Draw the section inside the selected room');
    expect(store().history.lastSeq).toBe(seq);
  });

  it('drops a piece under 100 mm', () => {
    setup();
    const seq = store().history.lastSeq;
    // only 50 mm of this rectangle lies inside the room
    expect(addCeilingRect({ x: 3900, y: 500 }, { x: 5000, y: 2500 }, 2200)).toBe(false);
    expect(store().history.lastSeq).toBe(seq);
  });

  it('draws the whole rectangle when no room is in scope', () => {
    setup();
    useUiStore.setState({ ceilingScope: null });
    expect(addCeilingRect({ x: 3000, y: 500 }, { x: 5000, y: 2500 }, 2200)).toBe(true);
  });

  it('is cleared by setTool', () => {
    setup();
    useUiStore.getState().setTool('select');
    expect(useUiStore.getState().ceilingScope).toBeNull();
  });
});

describe('setTrimDimension', () => {
  const setup = () => {
    drawRect(4100, 3600);
    return Object.values(store().project.walls)[0]!;
  };
  const face = (id: Id) => store().project.walls[id]!.faces.left;
  const say = () => useUiStore.getState().message;

  it('changes one dimension of a trim that is on, in one commit', () => {
    const wall = setup();
    const before = store().history.cursor;
    expect(setTrimDimension(wall.id, 'left', 'skirting', 'height', 120)).toBe(true);
    expect(face(wall.id).skirting).toEqual({ height: 120, depth: 15 });
    expect(store().history.cursor).toBe(before + 1);
    expect(setTrimDimension(wall.id, 'left', 'skirting', 'depth', 30)).toBe(true);
    expect(face(wall.id).skirting).toEqual({ height: 120, depth: 30 });
    store().undo();
    expect(face(wall.id).skirting).toEqual({ height: 120, depth: 15 });
  });

  it('does nothing when the trim is absent, or the value is unchanged', () => {
    const wall = setup();
    const before = store().history.cursor;
    say();
    expect(face(wall.id).crown).toBeUndefined();
    expect(setTrimDimension(wall.id, 'left', 'crown', 'height', 100)).toBe(false);
    expect(face(wall.id).crown).toBeUndefined();
    expect(setTrimDimension(wall.id, 'left', 'skirting', 'height', 80)).toBe(false);
    expect(setTrimDimension('nope', 'left', 'skirting', 'height', 90)).toBe(false);
    expect(store().history.cursor).toBe(before);
  });

  it('keeps the other side and the other trim as they were', () => {
    const wall = setup();
    setWallTrim(wall.id, 'left', 'crown', DEFAULT_CROWN);
    setTrimDimension(wall.id, 'left', 'crown', 'depth', 55);
    expect(face(wall.id).crown).toEqual({ height: 60, depth: 55 });
    expect(face(wall.id).skirting).toEqual({ height: 80, depth: 15 });
    expect(store().project.walls[wall.id]!.faces.right.skirting).toEqual({ height: 80, depth: 15 });
  });

  it.each([
    ['skirting', 'height', [10, 300]],
    ['skirting', 'depth', [1, 50]],
    ['crown', 'height', [10, 300]],
    ['crown', 'depth', [1, 100]],
  ] as const)('enforces the range of %s %s', (kind, dimension, [lo, hi]) => {
    const wall = setup();
    setWallTrim(wall.id, 'left', 'crown', DEFAULT_CROWN);
    const before = store().history.cursor;
    for (const bad of [lo - 1, hi + 1, 12.5, Number.NaN]) {
      say();
      expect(setTrimDimension(wall.id, 'left', kind, dimension, bad)).toBe(false);
      expect(say()).toMatch(new RegExp(`${kind} ${dimension} must be from`));
    }
    expect(store().history.cursor).toBe(before);
    expect(setTrimDimension(wall.id, 'left', kind, dimension, lo)).toBe(true);
    expect(setTrimDimension(wall.id, 'left', kind, dimension, hi)).toBe(true);
    expect(face(wall.id)[kind]![dimension]).toBe(hi);
  });
});
