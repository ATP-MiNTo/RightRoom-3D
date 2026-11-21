import { describe, expect, it } from 'vitest';
import {
  NewerSchemaError,
  SchemaValidationError,
  checkIntegrity,
  isDoorKind,
  hasGlass,
  hasOpacity,
  glassLightBlock,
  opacityBucket,
  openingOpacity,
  DEFAULT_BEAM_ANGLE,
  DEFAULT_STRIP_LENGTH,
  LAMP_LUMENS,
  MAX_LUMENS,
  MIN_LUMENS,
  hasTilt,
  lightLength,
  lightTilt,
  LIGHT_KINDS,
  LIGHT_PRESETS,
  PRESET_KELVIN,
  hasBeamAngle,
  isCeilingKind,
  lightBeamAngle,
  KIND_FIELDS,
  hasHinge,
  hasLeaves,
  hasPanels,
  hasSwing,
  openingActiveLeaf,
  openingFixedPanel,
  openingHinge,
  openingLeafSplit,
  openingPanels,
  openingSwing,
  type Opening,
  createEmptyProject,
  migrateProject,
  newId,
  parseHistoryEntry,
  parseLibraryItem,
  parseProject,
  type Project,
} from './index';

function sample(): Project {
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
  return p;
}

describe('parseProject', () => {
  it('accepts a valid project and survives a JSON round trip', () => {
    const p = sample();
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('ignores the retired per-part flipX flag in stored documents', () => {
    const p = sample();
    const part = {
      id: 'p1',
      objectId: 'o1',
      name: 'Corner',
      shape: { kind: 'lshape' as const, size: { x: 800, y: 700, z: 600 }, cut: { x: 300, y: 200 } },
      position: { x: 0, y: 350, z: 0 },
      rotation: { x: 0, y: 30, z: 0 },
      resize: {
        x: { mode: 'stretch' as const, anchor: 'min' as const },
        y: { mode: 'stretch' as const, anchor: 'min' as const },
        z: { mode: 'stretch' as const, anchor: 'min' as const },
      },
    };
    p.parts.p1 = { ...part, flipX: true } as typeof part;
    const back = parseProject(JSON.parse(JSON.stringify(p)));
    expect('flipX' in back.parts.p1!).toBe(false);
    expect(back.parts.p1).toEqual(part);
  });

  it('parses objects with and without a room', () => {
    const base = {
      name: 'x',
      kind: 'furniture' as const,
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      partIds: [],
      includeInPlanExport: true,
      locked: false,
      hidden: false,
    };
    const p = sample();
    p.objects.old = { ...base, id: 'old', roomId: 'r1', variantId: 'v1' };
    p.objects.outside = { ...base, id: 'outside' };
    const back = parseProject(JSON.parse(JSON.stringify(p)));
    expect(back.objects.old).toEqual(p.objects.old);
    expect(back.objects.outside).toEqual(p.objects.outside);
    expect('roomId' in back.objects.outside!).toBe(false);
  });

  it('rejects fractional millimetres and names the field path', () => {
    const p = sample();
    p.nodes.n1!.pos.x = 10.5;
    expect(() => parseProject(p)).toThrow(SchemaValidationError);
    expect(() => parseProject(p)).toThrow(/nodes\.n1\.pos\.x/);
  });

  it('keeps a stored grow side, and parses a wall without one', () => {
    const p = sample();
    expect('grow' in parseProject(p).walls.w1!).toBe(false);
    p.walls.w1!.grow = 'left';
    const back = parseProject(JSON.parse(JSON.stringify(p)));
    expect(back.walls.w1!.grow).toBe('left');
    p.walls.w1!.grow = 'up' as never;
    expect(() => parseProject(p)).toThrow(/grow/);
  });

  it('rejects odd wall thickness', () => {
    const p = sample();
    p.walls.w1!.thickness = 101;
    expect(() => parseProject(p)).toThrow(/thickness/);
  });

  it('parses old projects whose environment has only a mood, and leaves the field absent', () => {
    const p = sample();
    expect(p.environment).toEqual({ mood: 'day' });
    const back = parseProject(JSON.parse(JSON.stringify(p)));
    expect(back.environment).toEqual({ mood: 'day' });
    expect('envLight' in back.environment).toBe(false);
    expect(back.schemaVersion).toBe(p.schemaVersion);
  });

  it('keeps an explicit environment light flag through a round trip, and rejects a non-boolean', () => {
    for (const envLight of [true, false]) {
      const p = sample();
      p.environment.envLight = envLight;
      expect(parseProject(JSON.parse(JSON.stringify(p))).environment.envLight).toBe(envLight);
    }
    const p = sample();
    p.environment.envLight = 'yes' as never;
    expect(() => parseProject(p)).toThrow(/envLight/);
  });

  it('rejects a newer schema version', () => {
    expect(() => parseProject({ ...sample(), schemaVersion: 3 })).toThrow(NewerSchemaError);
  });
});

describe('wall trims', () => {
  const withTrim = (trim: { height: number; depth: number }) => {
    const p = sample();
    p.walls.w1!.faces.left = { skirting: trim, crown: { height: 60, depth: 20 } };
    return JSON.parse(JSON.stringify(p)) as unknown;
  };

  it('accepts a positive whole-millimetre trim size', () => {
    expect(() => parseProject(withTrim({ height: 300, depth: 1 }))).not.toThrow();
  });

  it('rejects a zero, negative or fractional trim size', () => {
    for (const trim of [
      { height: 0, depth: 15 },
      { height: 80, depth: -2 },
      { height: 80.5, depth: 15 },
    ])
      expect(() => parseProject(withTrim(trim))).toThrow(SchemaValidationError);
  });
});

describe('object rotation', () => {
  const withRotation = (rotation: { x: number; y: number; z: number }) => {
    const p = sample();
    p.objects.o1 = {
      id: 'o1',
      name: 'x',
      kind: 'furniture',
      position: { x: 0, y: 0, z: 0 },
      rotation,
      partIds: [],
      includeInPlanExport: true,
      locked: false,
      hidden: false,
    };
    return JSON.parse(JSON.stringify(p)) as unknown;
  };

  it('accepts a swivel, a tilt and a pivot within a quarter turn', () => {
    const back = parseProject(withRotation({ x: -90, y: 270, z: 45 }));
    expect(back.objects.o1!.rotation).toEqual({ x: -90, y: 270, z: 45 });
  });

  it('keeps parsing old documents that only hold 0 for tilt and pivot', () => {
    expect(() => parseProject(withRotation({ x: 0, y: 30, z: 0 }))).not.toThrow();
  });

  it('rejects a tilt or pivot beyond 90 degrees', () => {
    expect(() => parseProject(withRotation({ x: 91, y: 0, z: 0 }))).toThrow(SchemaValidationError);
    expect(() => parseProject(withRotation({ x: 0, y: 0, z: -120 }))).toThrow(
      SchemaValidationError,
    );
  });
});

describe('migrateProject', () => {
  it('is the identity for the current version', () => {
    const p = sample();
    expect(migrateProject(p)).toBe(p);
  });
  it('applies each step in order up to the target version', () => {
    const steps = {
      1: (d: unknown) => ({ ...(d as object), schemaVersion: 2, a: 1 }),
      2: (d: unknown) => ({ ...(d as object), schemaVersion: 3, b: 2 }),
    };
    expect(migrateProject({ schemaVersion: 1 }, 3, steps)).toEqual({
      schemaVersion: 3,
      a: 1,
      b: 2,
    });
  });
  it('fails clearly when a step is missing or the document is newer', () => {
    expect(() => migrateProject({ schemaVersion: 1 }, 2, {})).toThrow(/No migration from schema 1/);
    expect(() => migrateProject({ schemaVersion: 4 })).toThrow(NewerSchemaError);
  });
  it('rejects documents without a usable version', () => {
    expect(() => migrateProject(null)).toThrow(/schemaVersion/);
    expect(() => migrateProject({})).toThrow(/schemaVersion/);
    expect(() => migrateProject({ schemaVersion: 'x' })).toThrow(/Invalid/);
    expect(() => migrateProject({ schemaVersion: 0 })).toThrow(/Invalid/);
  });
});

describe('migration 1 to 2 (brightness to lumens)', () => {
  const v1 = (lights: Record<string, unknown>) => ({
    ...(JSON.parse(JSON.stringify(sample())) as Record<string, unknown>),
    schemaVersion: 1,
    lights,
  });
  const lamp = (kind: string, brightness: unknown, extra: Record<string, unknown> = {}) => ({
    id: 'l',
    kind,
    position: { x: 0, y: 2000, z: 0 },
    on: true,
    brightness,
    preset: 'warm',
    kelvin: 2700,
    ...extra,
  });

  it('turns each lamp brightness into lumens of its kind and drops brightness', () => {
    const out = migrateProject(
      v1({
        a: lamp('ceiling', 0.8),
        b: lamp('pendant', 1),
        c: lamp('spot', 1, { beamAngle: 30 }),
        d: lamp('strip', 0.5),
        e: lamp('table', 0),
        f: lamp('floor', 1),
        g: lamp('wall', 0.5),
      }),
    ) as { schemaVersion: number; lights: Record<string, Record<string, unknown>> };
    expect(out.schemaVersion).toBe(2);
    const lm = Object.fromEntries(Object.entries(out.lights).map(([k, l]) => [k, l.lumens]));
    expect(lm).toEqual({ a: 1280, b: 500, c: 250, d: 400, e: 50, f: 1000, g: 300 });
    for (const l of Object.values(out.lights)) expect('brightness' in l).toBe(false);
    expect(out.lights.c).toMatchObject({ beamAngle: 30, preset: 'warm', kelvin: 2700 });
  });

  it('produces a document that parses, and survives odd input', () => {
    const odd = v1({
      a: lamp('ceiling', 0.8),
      b: lamp('ceiling', 'x'),
      c: lamp('mystery', 0.5),
      d: lamp('ceiling', 7),
    });
    const parsed = migrateProject(odd) as { lights: Record<string, { lumens: number }> };
    expect(parsed.lights.b!.lumens).toBe(1280);
    expect(parsed.lights.c!.lumens).toBe(800);
    expect(parsed.lights.d!.lumens).toBe(11200);
    expect(() => parseProject(v1({ a: lamp('ceiling', 0.5) }))).not.toThrow();
    expect(parseProject(v1({ a: lamp('ceiling', 0.5) })).lights.a!.lumens).toBe(800);
  });

  it('copes with a project with no lights record or a non-object lamp', () => {
    const none: Record<string, unknown> = {
      ...(JSON.parse(JSON.stringify(sample())) as Record<string, unknown>),
      schemaVersion: 1,
    };
    delete none.lights;
    expect((migrateProject(none) as { schemaVersion: number }).schemaVersion).toBe(2);
    const junk = migrateProject(v1({ a: 5 })) as { lights: Record<string, unknown> };
    expect(junk.lights.a).toBe(5);
  });
});

describe('checkIntegrity', () => {
  it('passes a consistent project', () => {
    expect(checkIntegrity(sample())).toEqual([]);
  });

  it('reports dangling node references', () => {
    const p = sample();
    p.walls.w1!.startNodeId = 'missing';
    expect(checkIntegrity(p)).toContain('wall w1: unknown start node missing');
  });

  it('reports duplicate endpoints and openings outside the wall', () => {
    const p = sample();
    p.walls.w2 = { ...p.walls.w1!, id: 'w2', startNodeId: 'n2', endNodeId: 'n1' };
    p.openings.o1 = {
      id: 'o1',
      wallId: 'w1',
      kind: 'swingDoor',
      offset: 3500,
      width: 900,
      height: 2100,
      sill: 0,
      frame: { depth: 100, width: 50 },
    };
    const problems = checkIntegrity(p);
    expect(problems.some((s) => s.includes('same endpoints'))).toBe(true);
    expect(problems.some((s) => s.includes('opening o1: lies outside'))).toBe(true);
  });

  it('reports unknown levels, bad thickness and mismatched part ownership', () => {
    const p = sample();
    p.nodes.n1!.levelId = 'L?';
    p.walls.w1!.levelId = 'L?';
    p.walls.w1!.thickness = 15;
    p.ceilings.c1 = {
      id: 'c1',
      levelId: 'L?',
      polygon: [],
      shape: { kind: 'flat', height: 2700 },
    } as never;
    const levelId = Object.keys(p.levels)[0]!;
    p.rooms.r1 = { id: 'r1', levelId, name: 'R', wallIds: [], variantIds: [], activeVariantId: '' };
    p.objects.o1 = {
      id: 'o1',
      name: 'x',
      roomId: 'r1',
      variantId: 'v',
      kind: 'furniture',
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      partIds: ['p1'],
      includeInPlanExport: true,
      locked: false,
      hidden: false,
    };
    p.parts.p1 = {
      id: 'p1',
      objectId: 'other',
      name: 'p',
      shape: { kind: 'box', size: { x: 1, y: 1, z: 1 } },
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      resize: {
        x: { mode: 'stretch', anchor: 'min' },
        y: { mode: 'stretch', anchor: 'min' },
        z: { mode: 'stretch', anchor: 'min' },
      },
    };
    const text = checkIntegrity(p).join('\n');
    expect(text).toMatch(/node n1: unknown level L\?/);
    expect(text).toMatch(/wall w1: unknown level/);
    expect(text).toMatch(/thickness 15 must be even/);
    expect(text).toMatch(/ceiling c1: unknown level/);
    expect(text).toMatch(/part p1: belongs to other/);
    expect(text).toMatch(/part p1: unknown object other/);
  });

  it('accepts an object with no room and still rejects an unknown room', () => {
    const p = sample();
    p.objects.o1 = {
      id: 'o1',
      name: 'x',
      kind: 'furniture',
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      partIds: [],
      includeInPlanExport: true,
      locked: false,
      hidden: false,
    };
    expect(checkIntegrity(p)).toEqual([]);
    p.objects.o1.roomId = 'nope';
    expect(checkIntegrity(p).join('\n')).toMatch(/object o1: unknown room nope/);
  });

  it('reports dangling object, part and room references', () => {
    const p = sample();
    p.rooms.r1 = {
      id: 'r1',
      levelId: Object.keys(p.levels)[0]!,
      name: 'R',
      wallIds: ['ghost'],
      variantIds: ['v1'],
      activeVariantId: 'v2',
    };
    p.objects.o1 = {
      id: 'o1',
      name: 'x',
      roomId: 'nope',
      variantId: 'v1',
      kind: 'furniture',
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      partIds: ['p9'],
      childObjectIds: ['o9'],
      includeInPlanExport: true,
      locked: false,
      hidden: false,
    };
    const text = checkIntegrity(p).join('\n');
    expect(text).toMatch(/unknown wall ghost/);
    expect(text).toMatch(/active variant v2/);
    expect(text).toMatch(/unknown variant v1/);
    expect(text).toMatch(/unknown room nope/);
    expect(text).toMatch(/unknown part p9/);
    expect(text).toMatch(/unknown child o9/);
  });

  it('reports an object variant that is unknown, has no room or belongs to another room', () => {
    const p = sample();
    const levelId = Object.keys(p.levels)[0]!;
    p.rooms.r1 = {
      id: 'r1',
      levelId,
      name: 'R1',
      wallIds: [],
      variantIds: ['v1'],
      activeVariantId: 'v1',
    };
    p.rooms.r2 = {
      id: 'r2',
      levelId,
      name: 'R2',
      wallIds: [],
      variantIds: ['v2'],
      activeVariantId: 'v2',
    };
    p.variants.v1 = { id: 'v1', roomId: 'r1', name: 'Design A', faceMaterials: {} };
    p.variants.v2 = { id: 'v2', roomId: 'r2', name: 'Design A', faceMaterials: {} };
    p.objects.o1 = {
      id: 'o1',
      name: 'x',
      roomId: 'r1',
      variantId: 'v1',
      kind: 'furniture',
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      partIds: [],
      includeInPlanExport: true,
      locked: false,
      hidden: false,
    };
    expect(checkIntegrity(p)).toEqual([]);
    p.objects.o1.variantId = 'nope';
    expect(checkIntegrity(p)).toEqual(['object o1: unknown variant nope']);
    p.objects.o1.variantId = 'v2';
    expect(checkIntegrity(p)).toEqual(['object o1: variant v2 belongs to room r2']);
    delete p.objects.o1.roomId;
    expect(checkIntegrity(p)).toEqual(['object o1: has a variant but no room']);
  });
});

describe('other parsers', () => {
  it('validates library items and history entries', () => {
    const item = {
      id: 'a',
      name: 'Cab',
      category: 'storage',
      tags: [],
      createdAt: 'now',
      dims: { w: 800, d: 600, h: 720 },
      parts: [],
    };
    expect(parseLibraryItem(item).name).toBe('Cab');
    expect('mirrorX' in parseLibraryItem(item)).toBe(false);
    expect(parseLibraryItem({ ...item, mirrorX: true }).mirrorX).toBe(true);
    expect(() => parseLibraryItem({ ...item, mirrorX: 'yes' })).toThrow();
    expect(() => parseLibraryItem({ ...item, dims: { w: 1.5, d: 1, h: 1 } })).toThrow();
    const entry = {
      projectId: 'p',
      seq: 1,
      at: 'now',
      label: 'x',
      targetKind: 'wall',
      targetId: null,
      field: null,
      before: 1,
      after: 2,
      patches: [{ op: 'replace', path: ['walls', 'w', 'thickness'], value: 120 }],
      inverse: [],
    };
    expect(parseHistoryEntry(entry).seq).toBe(1);
    expect('targetName' in parseHistoryEntry(entry)).toBe(false);
    expect(parseHistoryEntry({ ...entry, targetName: 'Sofa' }).targetName).toBe('Sofa');
    expect(() => parseHistoryEntry({ ...entry, targetName: 3 })).toThrow();
    expect('lengthMode' in parseHistoryEntry(entry)).toBe(false);
    expect(parseHistoryEntry({ ...entry, lengthMode: 'centre' }).lengthMode).toBe('centre');
    expect(() => parseHistoryEntry({ ...entry, lengthMode: 'inner' })).toThrow();
    expect(() => parseHistoryEntry({ ...entry, seq: -1 })).toThrow();
  });

  it('newId makes distinct 12 character ids', () => {
    const a = newId();
    expect(a).toHaveLength(12);
    expect(newId()).not.toBe(a);
  });
});

describe('opening helpers', () => {
  it('treats every kind ending in Door as a door', () => {
    expect(isDoorKind('swingDoor')).toBe(true);
    expect(isDoorKind('slidingDoor')).toBe(true);
    expect(isDoorKind('doubleDoor')).toBe(true);
    expect(isDoorKind('fixedWindow')).toBe(false);
    expect(isDoorKind('casementWindow')).toBe(false);
  });

  it('gives glass to windows only', () => {
    expect(hasGlass('fixedWindow')).toBe(true);
    expect(hasGlass('casementWindow')).toBe(true);
    expect(hasGlass('slidingWindow')).toBe(true);
    expect(hasGlass('swingDoor')).toBe(false);
    expect(hasGlass('slidingDoor')).toBe(false);
    expect(hasGlass('doubleDoor')).toBe(false);
  });

  it('gives an opacity to windows only, defaulting to clear', () => {
    expect(hasOpacity('fixedWindow')).toBe(true);
    expect(hasOpacity('swingDoor')).toBe(false);
    expect(openingOpacity({})).toBe(0);
    expect(openingOpacity({ opacity: 35 })).toBe(35);
  });

  it('rounds opacity to 5 percent buckets and blocks light in proportion', () => {
    expect([0, 2, 3, 47, 48, 52, 100].map(opacityBucket)).toEqual([0, 0, 5, 45, 50, 50, 100]);
    expect([0, 2, 25, 47, 48, 50, 100].map(glassLightBlock)).toEqual([
      0, 0, 0.25, 0.45, 0.5, 0.5, 1,
    ]);
  });

  it('defaults a missing swing to in and a missing hinge to left', () => {
    expect(openingSwing({})).toBe('in');
    expect(openingSwing({ swing: 'out' })).toBe('out');
    expect(openingHinge({})).toBe('left');
    expect(openingHinge({ hinge: 'right' })).toBe('right');
  });
});

describe('opening kind fields', () => {
  it('says which kinds swing, have a hinge, leaves or panels', () => {
    expect(['swingDoor', 'doubleDoor', 'casementWindow'].every((k) => hasSwing(k as never))).toBe(
      true,
    );
    expect(hasSwing('slidingDoor')).toBe(false);
    expect(hasSwing('fixedWindow')).toBe(false);
    expect(hasHinge('swingDoor')).toBe(true);
    expect(hasHinge('casementWindow')).toBe(true);
    expect(hasHinge('doubleDoor')).toBe(false);
    expect(hasLeaves('doubleDoor')).toBe(true);
    expect(hasLeaves('swingDoor')).toBe(false);
    expect(hasPanels('slidingDoor')).toBe(true);
    expect(hasPanels('slidingWindow')).toBe(true);
    expect(hasPanels('doubleDoor')).toBe(false);
    expect(Object.keys(KIND_FIELDS)).toHaveLength(6);
  });

  it('defaults the new fields', () => {
    expect(openingActiveLeaf({})).toBe('left');
    expect(openingActiveLeaf({ activeLeaf: 'right' })).toBe('right');
    expect(openingLeafSplit({})).toBe(50);
    expect(openingLeafSplit({ leafSplit: 65 })).toBe(65);
    expect(openingPanels({})).toBe(2);
    expect(openingPanels({ panels: 4 })).toBe(4);
    expect(openingFixedPanel({})).toBe('none');
    expect(openingFixedPanel({ fixedPanel: 'right' })).toBe('right');
  });

  const door = (extra: Partial<Opening>): Opening => ({
    id: 'o1',
    wallId: 'w1',
    kind: 'doubleDoor',
    offset: 500,
    width: 1600,
    height: 2100,
    sill: 0,
    frame: { depth: 100, width: 50 },
    ...extra,
  });

  it('round-trips the new fields through the zod schema', () => {
    const p = sample();
    p.openings.o1 = door({ activeLeaf: 'right', leafSplit: 65, swing: 'out' });
    p.openings.o2 = door({
      id: 'o2',
      kind: 'slidingDoor',
      panels: 3,
      fixedPanel: 'left',
      offset: 2400,
      width: 1200,
    });
    const back = parseProject(JSON.parse(JSON.stringify(p)));
    expect(back.openings.o1).toEqual(p.openings.o1);
    expect(back.openings.o2).toEqual(p.openings.o2);
  });

  it('rejects out-of-range values when parsing', () => {
    for (const bad of [{ leafSplit: 49 }, { leafSplit: 81 }, { leafSplit: 60.5 }, { panels: 5 }]) {
      const p = sample();
      p.openings.o1 = door(bad as Partial<Opening>);
      expect(() => parseProject(JSON.parse(JSON.stringify(p)))).toThrow(SchemaValidationError);
    }
  });

  it('round-trips an opacity and rejects one outside 0 to 100', () => {
    const p = sample();
    p.openings.o1 = door({ kind: 'fixedWindow', sill: 900, opacity: 35 });
    expect(parseProject(JSON.parse(JSON.stringify(p))).openings.o1).toEqual(p.openings.o1);
    for (const bad of [-1, 101, 12.5]) {
      p.openings.o1 = door({ kind: 'fixedWindow', opacity: bad });
      expect(() => parseProject(JSON.parse(JSON.stringify(p)))).toThrow(SchemaValidationError);
    }
  });

  it('integrity accepts the limits and rejects values outside them', () => {
    const check = (extra: Partial<Opening>) => {
      const p = sample();
      p.openings.o1 = door(extra);
      return checkIntegrity(p);
    };
    expect(check({ leafSplit: 50 })).toEqual([]);
    expect(check({ leafSplit: 80 })).toEqual([]);
    expect(check({ kind: 'slidingWindow', panels: 4 })).toEqual([]);
    expect(check({ leafSplit: 49 }).join()).toContain('leaf split 49');
    expect(check({ leafSplit: 81 }).join()).toContain('leaf split 81');
    expect(check({ leafSplit: 60.5 }).join()).toContain('leaf split 60.5');
    expect(check({ panels: 5 as never }).join()).toContain('5 panels');
    expect(check({ kind: 'fixedWindow', opacity: 0 })).toEqual([]);
    expect(check({ kind: 'fixedWindow', opacity: 100 })).toEqual([]);
    expect(check({ kind: 'fixedWindow', opacity: 101 }).join()).toContain('opacity 101');
    expect(check({ kind: 'fixedWindow', opacity: 5.5 }).join()).toContain('opacity 5.5');
  });
});

describe('library item maker source', () => {
  const shape = (over: Record<string, unknown> = {}) => ({
    id: 's1',
    kind: 'box',
    size: { x: 800, y: 400, z: 800 },
    position: { x: 0, y: 200, z: 0 },
    rotation: { x: 0, y: 45.5, z: 0 },
    color: '#aa8855',
    operation: 'add',
    ...over,
  });
  const item = (maker?: unknown) => ({
    id: 'a',
    name: 'Stool',
    category: 'furniture',
    tags: [],
    createdAt: 'now',
    dims: { w: 800, d: 800, h: 400 },
    parts: [],
    ...(maker === undefined ? {} : { maker }),
  });

  it('round-trips box, cylinder and sphere shapes', () => {
    const shapes = [
      shape(),
      shape({
        id: 's2',
        kind: 'cylinder',
        size: undefined,
        radius: 100,
        height: 500,
        operation: 'subtract',
      }),
      shape({ id: 's3', kind: 'sphere', size: undefined, radius: 50 }),
    ].map((s) => JSON.parse(JSON.stringify(s)) as unknown);
    const parsed = parseLibraryItem(item({ version: 1, shapes }));
    expect(parsed.maker?.shapes).toEqual(shapes);
    expect(parseLibraryItem(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });

  it('keeps items without a maker source parsing, without adding the field', () => {
    expect('maker' in parseLibraryItem(item())).toBe(false);
  });

  it('rejects bad shapes', () => {
    const bad = (s: unknown) => () => parseLibraryItem(item({ version: 1, shapes: [s] }));
    expect(bad(shape({ size: { x: 800.5, y: 400, z: 800 } }))).toThrow();
    expect(bad(shape({ size: { x: 0, y: 400, z: 800 } }))).toThrow();
    expect(bad(shape({ position: { x: 1.5, y: 0, z: 0 } }))).toThrow();
    expect(bad(shape({ color: 'red' }))).toThrow();
    expect(bad(shape({ color: '#abc' }))).toThrow();
    expect(bad(shape({ operation: 'xor' }))).toThrow();
    expect(bad(shape({ kind: 'cone' }))).toThrow();
    expect(bad(shape({ kind: 'sphere', size: undefined, radius: 0 }))).toThrow();
    expect(bad(shape({ kind: 'cylinder', size: undefined, radius: 10 }))).toThrow();
    expect(() => parseLibraryItem(item({ version: 2, shapes: [shape()] }))).toThrow();
    expect(() => parseLibraryItem(item({ version: 1, shapes: [] }))).toThrow();
  });

  it('caps a source at 100 shapes', () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => shape({ id: `s${i}` })) as unknown[];
    expect(parseLibraryItem(item({ version: 1, shapes: many(100) })).maker?.shapes).toHaveLength(
      100,
    );
    expect(() => parseLibraryItem(item({ version: 1, shapes: many(101) }))).toThrow();
  });
});

describe('lights and site', () => {
  const lamp = (over: Record<string, unknown> = {}) => ({
    id: 'l1',
    kind: 'ceiling',
    position: { x: 100, y: 2400, z: 200 },
    on: true,
    lumens: 1600,
    preset: 'warm',
    kelvin: 2700,
    ...over,
  });
  const withLight = (over: Record<string, unknown> = {}) => {
    const p = JSON.parse(JSON.stringify(sample())) as Record<string, unknown>;
    p.lights = { l1: lamp(over) };
    return p;
  };

  it('accepts a lamp with no room and one with every optional field', () => {
    expect(parseProject(withLight()).lights.l1!.roomId).toBeUndefined();
    const full = parseProject(
      withLight({ kind: 'spot', roomId: 'r1', yaw: 90, beamAngle: 60, preset: 'custom' }),
    );
    expect(full.lights.l1).toMatchObject({ kind: 'spot', beamAngle: 60, yaw: 90 });
  });

  it('accepts every kind and preset', () => {
    for (const kind of LIGHT_KINDS) expect(() => parseProject(withLight({ kind }))).not.toThrow();
    for (const preset of LIGHT_PRESETS)
      expect(() => parseProject(withLight({ preset }))).not.toThrow();
  });

  it('rejects an unknown kind or preset, including the unbuilt window kind', () => {
    expect(() => parseProject(withLight({ kind: 'window' }))).toThrow(SchemaValidationError);
    expect(() => parseProject(withLight({ kind: 'lava' }))).toThrow();
    expect(() => parseProject(withLight({ preset: 'neon' }))).toThrow();
  });

  it('keeps kelvin from 1800 to 10000 and lumens whole, from 50 to 20000', () => {
    expect(() => parseProject(withLight({ kelvin: 1800 }))).not.toThrow();
    expect(() => parseProject(withLight({ kelvin: 10000 }))).not.toThrow();
    expect(() => parseProject(withLight({ kelvin: 1799 }))).toThrow();
    expect(() => parseProject(withLight({ kelvin: 10001 }))).toThrow();
    expect(() => parseProject(withLight({ lumens: 50 }))).not.toThrow();
    expect(() => parseProject(withLight({ lumens: 20000 }))).not.toThrow();
    expect(() => parseProject(withLight({ lumens: 49 }))).toThrow();
    expect(() => parseProject(withLight({ lumens: 20001 }))).toThrow();
    expect(() => parseProject(withLight({ lumens: 800.5 }))).toThrow();
    expect(() => parseProject(withLight({ lumens: undefined }))).toThrow();
  });

  it('allows a tilt from 0 to 80 on a spot only', () => {
    expect(() => parseProject(withLight({ kind: 'spot', tilt: 0 }))).not.toThrow();
    expect(() => parseProject(withLight({ kind: 'spot', tilt: 80 }))).not.toThrow();
    expect(() => parseProject(withLight({ kind: 'spot', tilt: 81 }))).toThrow();
    expect(() => parseProject(withLight({ kind: 'spot', tilt: -1 }))).toThrow();
    expect(() => parseProject(withLight({ kind: 'pendant', tilt: 10 }))).toThrow(/tilt/);
  });

  it('allows a whole-mm length from 100 to 10000 on a strip only', () => {
    expect(() => parseProject(withLight({ kind: 'strip', length: 100 }))).not.toThrow();
    expect(() => parseProject(withLight({ kind: 'strip', length: 10000 }))).not.toThrow();
    expect(() => parseProject(withLight({ kind: 'strip', length: 99 }))).toThrow();
    expect(() => parseProject(withLight({ kind: 'strip', length: 10001 }))).toThrow();
    expect(() => parseProject(withLight({ kind: 'strip', length: 1000.5 }))).toThrow();
    expect(() => parseProject(withLight({ kind: 'spot', length: 1000 }))).toThrow(/length/);
  });

  it('reads the tilt, length and lumens helpers with their defaults', () => {
    expect(lightTilt({})).toBe(0);
    expect(lightTilt({ tilt: 30 })).toBe(30);
    expect(lightLength({})).toBe(DEFAULT_STRIP_LENGTH);
    expect(lightLength({ length: 2500 })).toBe(2500);
    expect(hasTilt('spot')).toBe(true);
    expect(hasTilt('pendant')).toBe(false);
    for (const kind of LIGHT_KINDS) {
      expect(LAMP_LUMENS[kind]).toBeGreaterThanOrEqual(MIN_LUMENS);
      expect(LAMP_LUMENS[kind]).toBeLessThanOrEqual(MAX_LUMENS);
    }
  });

  it('allows a beam angle from 10 to 120 on a spot or pendant only', () => {
    expect(() => parseProject(withLight({ kind: 'pendant', beamAngle: 10 }))).not.toThrow();
    expect(() => parseProject(withLight({ kind: 'spot', beamAngle: 120 }))).not.toThrow();
    expect(() => parseProject(withLight({ kind: 'spot', beamAngle: 9 }))).toThrow();
    expect(() => parseProject(withLight({ kind: 'spot', beamAngle: 121 }))).toThrow();
    expect(() => parseProject(withLight({ kind: 'floor', beamAngle: 45 }))).toThrow(/beam angle/);
  });

  it('keeps the yaw in [0, 360) and the position whole millimetres', () => {
    expect(() => parseProject(withLight({ yaw: 359.5 }))).not.toThrow();
    expect(() => parseProject(withLight({ yaw: 360 }))).toThrow();
    expect(() => parseProject(withLight({ yaw: -1 }))).toThrow();
    expect(() => parseProject(withLight({ position: { x: 0.5, y: 0, z: 0 } }))).toThrow();
  });

  const withSite = (site: Record<string, unknown>) => {
    const p = JSON.parse(JSON.stringify(sample())) as { site: Record<string, unknown> };
    Object.assign(p.site, site);
    return p;
  };

  it('range-checks the site', () => {
    expect(() => parseProject(withSite({ lat: 90, lng: -180, northDeg: 360 }))).not.toThrow();
    expect(() => parseProject(withSite({ lat: 90.1 }))).toThrow();
    expect(() => parseProject(withSite({ lat: -91 }))).toThrow();
    expect(() => parseProject(withSite({ lng: 180.5 }))).toThrow();
    expect(() => parseProject(withSite({ lng: -181 }))).toThrow();
    expect(() => parseProject(withSite({ northDeg: -1 }))).toThrow();
    expect(() => parseProject(withSite({ northDeg: 361 }))).toThrow();
  });

  it('wants dateTime to be a valid ISO instant', () => {
    expect(() => parseProject(withSite({ dateTime: '2026-03-20T05:00:00.000Z' }))).not.toThrow();
    expect(() => parseProject(withSite({ dateTime: 'yesterday' }))).toThrow();
    expect(() => parseProject(withSite({ dateTime: '2026-13-40T00:00:00Z' }))).toThrow();
    expect(() => parseProject(withSite({ dateTime: '' }))).toThrow();
  });

  it('parses a history entry for a light', () => {
    const entry = {
      projectId: 'p',
      seq: 1,
      at: '2026-01-01T00:00:00.000Z',
      label: 'Add lamp',
      targetKind: 'light',
      targetId: 'l1',
      field: null,
      before: null,
      after: null,
      patches: [],
      inverse: [],
    };
    expect(parseHistoryEntry(entry).targetKind).toBe('light');
  });

  it('exposes the lamp helpers', () => {
    expect(isCeilingKind('pendant')).toBe(true);
    expect(isCeilingKind('strip')).toBe(true);
    expect(isCeilingKind('floor')).toBe(false);
    expect(isCeilingKind('wall')).toBe(false);
    expect(hasBeamAngle('spot')).toBe(true);
    expect(hasBeamAngle('ceiling')).toBe(false);
    expect(lightBeamAngle({})).toBe(DEFAULT_BEAM_ANGLE);
    expect(lightBeamAngle({ beamAngle: 30 })).toBe(30);
    expect(PRESET_KELVIN).toEqual({ warm: 2700, day: 5000, coolDay: 6500, moon: 4100 });
  });

  describe('integrity', () => {
    const problemsFor = (over: Record<string, unknown>) => {
      const p = sample();
      p.lights.l1 = lamp(over) as unknown as Project['lights'][string];
      return checkIntegrity(p).filter((x) => x.startsWith('light'));
    };

    it('passes a lamp with no room and a lamp in a real room', () => {
      expect(problemsFor({})).toEqual([]);
      const p = sample();
      p.rooms.r1 = {
        id: 'r1',
        levelId: Object.keys(p.levels)[0]!,
        name: 'Room',
        wallIds: ['w1'],
        variantIds: ['v1'],
        activeVariantId: 'v1',
      };
      p.variants.v1 = { id: 'v1', roomId: 'r1', name: 'A', faceMaterials: {} };
      p.lights.l1 = lamp({ roomId: 'r1', variantId: 'v1' }) as unknown as Project['lights'][string];
      expect(checkIntegrity(p).filter((x) => x.startsWith('light'))).toEqual([]);
    });

    it('reports an unknown room, variant or kind, and a variant without a room', () => {
      expect(problemsFor({ roomId: 'nope' })).toEqual(['light l1: unknown room nope']);
      expect(problemsFor({ variantId: 'nope' })).toEqual([
        'light l1: unknown variant nope',
        'light l1: has a variant but no room',
      ]);
      expect(problemsFor({ kind: 'window' })).toEqual(['light l1: unknown kind window']);
    });
  });
});
