import { MeshStandardMaterial, type BufferGeometry, type Texture } from 'three';
import type { PartShape } from '@rp/schema';
import { partGeometry } from './partGeometry';

/**
 * Shared three.js resources for object parts: one geometry per distinct shape and one material
 * per distinct look, reference-counted. A part holds what it uses with `retain` from an effect and
 * gives it back with `release`; the last release disposes it. `get` in render creates a missing
 * entry without holding it, so a render React throws away leaks no GPU memory (nothing is
 * uploaded until something draws it).
 */
export class RefCache<T extends { dispose(): void }> {
  private readonly entries = new Map<string, { value: T; count: number }>();
  /** Values whose key a newer value took while they were still held, with their holders. */
  private readonly orphans = new Map<T, number>();

  constructor(private readonly make: (key: string) => T) {}

  get(key: string): T {
    let e = this.entries.get(key);
    if (!e) {
      e = { value: this.make(key), count: 0 };
      this.entries.set(key, e);
    }
    return e.value;
  }

  /** Holds `value` under `key`; puts it back if the entry was released and dropped meanwhile. */
  retain(key: string, value: T): void {
    const e = this.entries.get(key);
    if (!e) this.entries.set(key, { value, count: 1 });
    else if (e.value === value) e.count++;
    // a newer value took the key: this holder keeps its own copy alive until it lets go
    else this.orphans.set(value, (this.orphans.get(value) ?? 0) + 1);
  }

  release(key: string, value: T): void {
    const orphan = this.orphans.get(value);
    if (orphan !== undefined) {
      if (orphan > 1) this.orphans.set(value, orphan - 1);
      else {
        this.orphans.delete(value);
        value.dispose();
      }
      return;
    }
    const e = this.entries.get(key);
    if (!e || e.value !== value) return;
    if (--e.count > 0) return;
    this.entries.delete(key);
    value.dispose();
  }

  /** Live entries and their holders (tests). */
  stats(): { entries: number; holders: number } {
    let holders = 0;
    for (const e of this.entries.values()) holders += e.count;
    return { entries: this.entries.size, holders };
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }
}

/** A short, exact key for a parametric shape (mesh parts have none). */
export function shapeKey(shape: PartShape): string {
  switch (shape.kind) {
    case 'box':
    case 'wedge':
      return `${shape.kind}:${shape.size.x},${shape.size.y},${shape.size.z}`;
    case 'cylinder':
      return `cylinder:${shape.radius},${shape.height}`;
    case 'lshape':
      return `lshape:${shape.size.x},${shape.size.y},${shape.size.z}:${shape.cut.x},${shape.cut.y}`;
    case 'mesh':
      return `mesh:${shape.assetId}`;
  }
}

function shapeFromKey(key: string): PartShape | null {
  const [kind, a = '', b = ''] = key.split(':');
  const n = a.split(',').map(Number);
  const c = b.split(',').map(Number);
  switch (kind) {
    case 'box':
    case 'wedge':
      return { kind, size: { x: n[0]!, y: n[1]!, z: n[2]! } };
    case 'cylinder':
      return { kind, radius: n[0]!, height: n[1]! };
    case 'lshape':
      return { kind, size: { x: n[0]!, y: n[1]!, z: n[2]! }, cut: { x: c[0]!, y: c[1]! } };
    default:
      return null;
  }
}

/** The stand-in for a shape `partGeometry` cannot build: the part draws nothing, as before. */
export const NO_GEOMETRY = { dispose: () => undefined } as unknown as BufferGeometry;

/** Shared part geometries by `shapeKey`, in metres with metre UVs (see partGeometry.ts). */
export const partGeometries = new RefCache<BufferGeometry>((key) => {
  const shape = shapeFromKey(key);
  return (shape && partGeometry(shape)) ?? NO_GEOMETRY;
});

/** How a part's material looks; the key of a shared material. */
export interface PartLook {
  color: string;
  roughness: number;
  map: Texture | null;
  normalMap: Texture | null;
}

const textureIds = new WeakMap<Texture, number>();
let nextTextureId = 1;
const textureId = (t: Texture | null): number => {
  if (!t) return 0;
  let id = textureIds.get(t);
  if (id === undefined) {
    id = nextTextureId++;
    textureIds.set(t, id);
  }
  return id;
};

/** Textures are told apart by identity, so a re-baked texture gets a new material. */
export const lookKey = (l: PartLook): string =>
  `${l.color}|${l.roughness}|${textureId(l.map)}|${textureId(l.normalMap)}`;

const looks = new Map<string, PartLook>();

/** Shared plain materials (no highlight, not a ghost), one per look. */
export const partMaterials = new RefCache<MeshStandardMaterial>((key) => {
  const l = looks.get(key);
  looks.delete(key);
  return new MeshStandardMaterial({
    color: l?.color ?? '#ffffff',
    roughness: l?.roughness ?? 1,
    map: l?.map ?? null,
    normalMap: l?.normalMap ?? null,
  });
});

/** The shared material for a look, created on first use. */
export function materialFor(look: PartLook): { key: string; material: MeshStandardMaterial } {
  const key = lookKey(look);
  if (!partMaterials.has(key)) looks.set(key, look);
  return { key, material: partMaterials.get(key) };
}
