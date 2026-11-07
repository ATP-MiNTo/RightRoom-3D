import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { addPreset, partsOf, setLean, updateObject, updatePart } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { partAtPoint } from './hitTest';

const store = () => useProjectStore.getState();

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
});

/** A cabinet whose left door stands above everything else, so it is the topmost part where it is. */
function raisedDoorCabinet() {
  const id = addPreset('cabinet', 2000, 1800)!;
  const door = partsOf(store().project, id).find((p) => p.name === 'Door left')!;
  updatePart(door.id, { position: { ...door.position, y: 1000 } });
  return id;
}

describe('partAtPoint', () => {
  it('picks the part on the same side of the object as the point', () => {
    const id = raisedDoorCabinet();
    const door = partsOf(store().project, id).find((p) => p.name === 'Door left')!;
    const at = { x: 2000 + door.position.x, y: 1800 + door.position.z };
    expect(partAtPoint(store().project, id, at)).toBe(door.id);
    expect(partAtPoint(store().project, id, { x: 2000 - door.position.x, y: at.y })).not.toBe(
      door.id,
    );
  });

  it('picks the mirrored part on a mirrored object', () => {
    const id = raisedDoorCabinet();
    const door = partsOf(store().project, id).find((p) => p.name === 'Door left')!;
    updateObject(id, { mirrorX: true });
    const mirroredAt = { x: 2000 - door.position.x, y: 1800 + door.position.z };
    expect(partAtPoint(store().project, id, mirroredAt)).toBe(door.id);
    expect(
      partAtPoint(store().project, id, { x: 2000 + door.position.x, y: mirroredAt.y }),
    ).not.toBe(door.id);
  });

  it('respects yaw on a mirrored object', () => {
    const id = raisedDoorCabinet();
    const door = partsOf(store().project, id).find((p) => p.name === 'Door left')!;
    updateObject(id, { mirrorX: true, rotation: { x: 0, y: 90, z: 0 } });
    // yaw 90 turns local +x towards -z, so the mirrored local x of -door.x lies at plan z - (-door.x)
    const at = { x: 2000 + door.position.z, y: 1800 + door.position.x };
    expect(partAtPoint(store().project, id, at)).toBe(door.id);
  });
});

describe('partAtPoint on a leaning object', () => {
  it('hits beyond the upright box once the object leans', () => {
    const id = addPreset('box', 2000, 1800)!;
    const size = partsOf(store().project, id)[0]!.shape;
    const half = size.kind === 'box' ? size.size.z / 2 : 0;
    const outside = { x: 2000, y: 1800 + half + 20 };
    expect(partAtPoint(store().project, id, outside)).toBeNull();
    setLean(id, 'x', 45);
    expect(partAtPoint(store().project, id, outside)).not.toBeNull();
  });
});
