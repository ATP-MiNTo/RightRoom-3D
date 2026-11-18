import { describe, expect, it } from 'vitest';
import { checkIntegrity, createEmptyProject, faceKey, parseFaceKey, parseProject } from './index';
import type { Project } from './index';

function withRoom(): Project {
  const p = createEmptyProject('Flat');
  const levelId = Object.keys(p.levels)[0]!;
  p.nodes.n1 = { id: 'n1', levelId, pos: { x: 0, y: 0 } };
  p.nodes.n2 = { id: 'n2', levelId, pos: { x: 4000, y: 0 } };
  p.walls.w1 = {
    id: 'w1',
    levelId,
    startNodeId: 'n1',
    endNodeId: 'n2',
    thickness: 100,
    faces: { left: {}, right: {} },
  };
  p.rooms.r1 = {
    id: 'r1',
    levelId,
    name: 'Room 1',
    wallIds: ['w1'],
    variantIds: ['v1'],
    activeVariantId: 'v1',
  };
  p.variants.v1 = { id: 'v1', roomId: 'r1', name: 'Design A', faceMaterials: {} };
  return p;
}

describe('face keys', () => {
  it('round-trips a wall id and side', () => {
    expect(faceKey('w1', 'left')).toBe('w1:left');
    expect(parseFaceKey('w1:right')).toEqual({ wallId: 'w1', side: 'right' });
  });

  it('rejects anything that is not <wallId>:<left|right>', () => {
    for (const bad of ['w1', 'w1:up', ':left', 'w1:left:x', '']) {
      expect(parseFaceKey(bad)).toBeNull();
    }
  });
});

describe('variant materials in the document', () => {
  it('survives a JSON round trip with a floor and face materials', () => {
    const p = withRoom();
    p.variants.v1!.floorMaterialId = 'oak';
    p.variants.v1!.faceMaterials[faceKey('w1', 'right')] = 'paint';
    p.ceilings.c1 = {
      id: 'c1',
      levelId: Object.keys(p.levels)[0]!,
      polygon: [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 1000 },
      ],
      shape: { kind: 'flat', height: 2700 },
      materialId: 'plaster',
    };
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(checkIntegrity(p)).toEqual([]);
  });
});

describe('checkIntegrity of variants', () => {
  it('accepts materials that are not in the library', () => {
    const p = withRoom();
    p.variants.v1!.floorMaterialId = 'deleted-material';
    p.variants.v1!.faceMaterials['w1:left'] = 'deleted-material';
    expect(checkIntegrity(p)).toEqual([]);
  });

  it('reports a variant of an unknown room', () => {
    const p = withRoom();
    p.variants.v2 = { id: 'v2', roomId: 'nope', name: 'Lost', faceMaterials: {} };
    expect(checkIntegrity(p)).toContain('variant v2: unknown room nope');
  });

  it('reports a face material key for an unknown wall', () => {
    const p = withRoom();
    p.variants.v1!.faceMaterials['gone:left'] = 'paint';
    expect(checkIntegrity(p)).toContain('variant v1: face material for unknown wall gone');
  });

  it('reports a face material key with an unknown side or shape', () => {
    const p = withRoom();
    p.variants.v1!.faceMaterials['w1:top'] = 'paint';
    p.variants.v1!.faceMaterials['w1'] = 'paint';
    const problems = checkIntegrity(p);
    expect(problems).toContain(
      'variant v1: face material key "w1:top" is not <wallId>:<left|right>',
    );
    expect(problems).toContain('variant v1: face material key "w1" is not <wallId>:<left|right>');
  });
});
