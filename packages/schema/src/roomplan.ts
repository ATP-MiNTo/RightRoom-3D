import { produce } from 'immer';
import { z } from 'zod';
import { newId } from './ids';
import { CURRENT_SCHEMA_VERSION, NewerSchemaError } from './migrate';
import type { Id, LibraryItem, Material, PartShape, Project } from './types';
import { libraryItemSchema, materialSchema } from './zod';

/**
 * The `.roomplan` project file: a zip holding `manifest.json`, `project.json` (the Project as
 * stored), `library.json` (the library items and materials it uses) and `assets/<sha256>.<ext>`
 * for every binary those name. Everything here is pure: the zip itself is built and read in the
 * web app, which passes the entries in.
 */
export const ROOMPLAN_FORMAT = 'rightroom-3d.roomplan';
export const ROOMPLAN_FORMAT_VERSION = 1;
export const ROOMPLAN_EXTENSION = '.roomplan';
export const MANIFEST_ENTRY = 'manifest.json';
export const PROJECT_ENTRY = 'project.json';
export const LIBRARY_ENTRY = 'library.json';

/** Limits applied to an untrusted file before anything is decompressed. */
export interface RoomplanLimits {
  /** Size of the zip file itself. */
  maxFileBytes: number;
  /** Sum of the uncompressed sizes of every entry that is read. */
  maxTotalBytes: number;
  /** Uncompressed size of one JSON entry. */
  maxJsonBytes: number;
  /** Entries in the zip, read or not. */
  maxEntries: number;
}
const GiB = 1024 ** 3;
export const ROOMPLAN_LIMITS: RoomplanLimits = {
  maxFileBytes: GiB,
  maxTotalBytes: GiB,
  maxJsonBytes: 256 * 1024 ** 2,
  maxEntries: 10_000,
};

/** A refused `.roomplan` file. The message is meant for the person importing it. */
export class RoomplanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomplanError';
  }
}

const HASH = /^[0-9a-f]{64}$/;
const MIME = /^[a-z]+\/[a-z0-9.+-]{1,100}$/;

export const roomplanAssetSchema = z.object({
  path: z.string(),
  hash: z.string().regex(HASH, 'hash must be a SHA-256 hex digest'),
  mime: z.string().regex(MIME, 'mime must be a media type'),
  bytes: z.number().int().nonnegative(),
});
export const roomplanManifestSchema = z.object({
  format: z.literal(ROOMPLAN_FORMAT),
  formatVersion: z.literal(ROOMPLAN_FORMAT_VERSION),
  appVersion: z.string(),
  schemaVersion: z.number().int().min(1),
  exportedAt: z.iso.datetime(),
  assets: z.array(roomplanAssetSchema),
});
export const roomplanLibrarySchema = z.object({
  items: z.array(libraryItemSchema),
  materials: z.array(materialSchema),
});
export type RoomplanAsset = z.infer<typeof roomplanAssetSchema>;
export type RoomplanManifest = z.infer<typeof roomplanManifestSchema>;
export interface RoomplanLibrary {
  items: LibraryItem[];
  materials: Material[];
}

const firstIssue = (error: z.ZodError): string => {
  const i = error.issues[0]!;
  return `${i.path.join('.') || '(root)'}: ${i.message}`;
};

/**
 * Validates `manifest.json`. A file from a newer format or a newer project schema is refused with
 * a message that says to update the app (`NewerSchemaError` for the schema).
 */
export function parseRoomplanManifest(raw: unknown): RoomplanManifest {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  if (r.format !== ROOMPLAN_FORMAT) throw new RoomplanError('This is not a .roomplan file.');
  if (typeof r.formatVersion === 'number' && r.formatVersion > ROOMPLAN_FORMAT_VERSION) {
    throw new RoomplanError(
      `This file was exported by a newer version of the app (format ${r.formatVersion}, this build reads up to ${ROOMPLAN_FORMAT_VERSION}). Update the app to import it.`,
    );
  }
  if (typeof r.schemaVersion === 'number' && r.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new NewerSchemaError(r.schemaVersion, CURRENT_SCHEMA_VERSION);
  }
  const result = roomplanManifestSchema.safeParse(raw);
  if (!result.success) {
    throw new RoomplanError(`manifest.json is not valid: ${firstIssue(result.error)}`);
  }
  return result.data;
}

/** Validates `library.json`: every item and material, with no id twice. */
export function parseRoomplanLibrary(raw: unknown): RoomplanLibrary {
  const result = roomplanLibrarySchema.safeParse(raw);
  if (!result.success) {
    throw new RoomplanError(`library.json is not valid: ${firstIssue(result.error)}`);
  }
  const { items, materials } = result.data;
  for (const list of [items, materials]) {
    const seen = new Set<string>();
    for (const { id } of list) {
      if (seen.has(id)) throw new RoomplanError(`library.json lists ${id} twice.`);
      seen.add(id);
    }
  }
  return { items, materials };
}

// ---- references ------------------------------------------------------------------------------

const uniq = (ids: Iterable<Id | undefined>): Id[] => [
  ...new Set([...ids].filter((i): i is Id => !!i)),
];
const meshAsset = (shape: PartShape): Id | undefined =>
  shape.kind === 'mesh' ? shape.assetId : undefined;

/** The library items the project's placed copies name. */
export const libraryItemIdsOf = (project: Project): Id[] =>
  uniq(Object.values(project.objects).map((o) => o.libraryItemId));

/**
 * Materials named by the project (parts, floors, wall faces of every design, ceilings) and by
 * the given library items' parts.
 */
export function materialIdsOf(project: Project, items: readonly LibraryItem[]): Id[] {
  return uniq([
    ...Object.values(project.parts).map((p) => p.materialId),
    ...Object.values(project.variants).flatMap((v) => [
      v.floorMaterialId,
      ...Object.values(v.faceMaterials),
    ]),
    ...Object.values(project.ceilings).map((c) => c.materialId),
    ...items.flatMap((i) => i.parts.map((p) => p.materialId)),
  ]);
}

/**
 * Asset hashes the project, the items and the materials name: mesh parts, item thumbnails and a
 * photo material's original, albedo and normal map.
 */
export function assetIdsOf(
  project: Project,
  items: readonly LibraryItem[],
  materials: readonly Material[],
): Id[] {
  return uniq([
    ...Object.values(project.parts).map((p) => meshAsset(p.shape)),
    ...items.flatMap((i) => [i.thumbnailAssetId, ...i.parts.map((p) => meshAsset(p.shape))]),
    ...materials.flatMap((m) =>
      m.source.kind === 'photo'
        ? [m.source.originalAssetId, m.source.albedoAssetId, m.source.normalAssetId]
        : [],
    ),
  ]);
}

// ---- names -----------------------------------------------------------------------------------

const EXT: Record<string, string> = {
  'model/gltf-binary': 'glb',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
};
/** Media types that are compressed already, so the zip stores them without deflating again. */
const PRECOMPRESSED = new Set(Object.keys(EXT));

export const extForMime = (mime: string): string => EXT[mime] ?? 'bin';
export const isPrecompressed = (mime: string): boolean => PRECOMPRESSED.has(mime);
export const assetPath = (hash: string, mime: string): string =>
  `assets/${hash}.${extForMime(mime)}`;

/** `<name>.roomplan`, with characters that file systems refuse replaced by `-`. */
export function roomplanFileName(projectName: string): string {
  const safe = projectName
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 120)
    .trim();
  return `${safe || 'project'}${ROOMPLAN_EXTENSION}`;
}

/**
 * True for a relative entry name with no `..` or `.` segment, no empty segment, no backslash, no
 * drive letter and no control character: one that cannot point outside the archive.
 */
export function isSafeEntryName(name: string): boolean {
  if (!name || name.length > 255) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(name)) return false;
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name)) return false;
  const segments = (name.endsWith('/') ? name.slice(0, -1) : name).split('/');
  return segments.every((s) => s !== '' && s !== '.' && s !== '..');
}

const ASSET_ENTRY = /^assets\/[0-9a-f]{64}\.[a-z0-9]{1,8}$/;
const READ_ENTRIES = new Set([MANIFEST_ENTRY, PROJECT_ENTRY, LIBRARY_ENTRY]);

/** One entry of the zip's central directory, as the unzipper reports it before reading it. */
export interface ZipEntryInfo {
  name: string;
  /** Declared uncompressed size. */
  originalSize: number;
}

/**
 * A guard the unzipper calls for each entry before decompressing it. It refuses (throws) unsafe
 * names, duplicate names, too many entries and too much data, and returns whether the entry is
 * one the import reads: the three JSON files and `assets/<sha256>.<ext>`. Other entries
 * (folders, anything unknown) are skipped unread. The declared sizes bound memory because the
 * unzipper writes each entry into a buffer of its declared size.
 */
export function createEntryGuard(
  limits: RoomplanLimits = ROOMPLAN_LIMITS,
): (entry: ZipEntryInfo) => boolean {
  let count = 0;
  let total = 0;
  const seen = new Set<string>();
  return ({ name, originalSize }) => {
    count += 1;
    if (count > limits.maxEntries) {
      throw new RoomplanError(`The file has more than ${limits.maxEntries} entries.`);
    }
    if (!isSafeEntryName(name)) throw new RoomplanError(`The file has an unsafe entry name.`);
    if (seen.has(name)) throw new RoomplanError(`The file lists ${name} twice.`);
    seen.add(name);
    const json = READ_ENTRIES.has(name);
    if (!json && !ASSET_ENTRY.test(name)) return false;
    if (!Number.isSafeInteger(originalSize) || originalSize < 0) {
      throw new RoomplanError(`The size of ${name} is not valid.`);
    }
    if (json && originalSize > limits.maxJsonBytes) {
      throw new RoomplanError(`${name} is too large.`);
    }
    total += originalSize;
    if (total > limits.maxTotalBytes) {
      throw new RoomplanError(
        `The file unpacks to more than ${Math.round(limits.maxTotalBytes / 1024 ** 2)} MB.`,
      );
    }
    return true;
  };
}

// ---- assets ----------------------------------------------------------------------------------

export interface VerifiedAsset {
  hash: string;
  mime: string;
  data: Uint8Array;
}

/**
 * Checks that every asset in `required` is listed in the manifest under its canonical path, that
 * its entry is in the zip with the listed size, and that its bytes hash to its name. Returns the
 * required assets only; anything else in the file is ignored.
 */
export async function verifyAssets(
  listed: readonly RoomplanAsset[],
  files: ReadonlyMap<string, Uint8Array>,
  required: readonly Id[],
  sha256: (data: Uint8Array) => Promise<string>,
): Promise<VerifiedAsset[]> {
  const byHash = new Map(listed.map((a) => [a.hash, a]));
  const out: VerifiedAsset[] = [];
  for (const hash of required) {
    const entry = byHash.get(hash);
    const data = entry && files.get(entry.path);
    if (!entry || !data) {
      throw new RoomplanError(`The file is missing the asset ${hash}, which the project uses.`);
    }
    if (entry.path !== assetPath(hash, entry.mime) || data.byteLength !== entry.bytes) {
      throw new RoomplanError(`The asset ${entry.path} does not match the manifest.`);
    }
    out.push({ hash, mime: entry.mime, data });
  }
  const digests = await Promise.all(out.map((a) => sha256(a.data)));
  digests.forEach((digest, i) => {
    if (digest !== out[i]!.hash) {
      throw new RoomplanError(`The asset ${out[i]!.hash} is damaged: its content does not match.`);
    }
  });
  return out;
}

// ---- merging into an existing library ----------------------------------------------------------

/** JSON with object keys sorted, so two values compare equal whatever their key order. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const src = v as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(src)
          .sort()
          .map((k) => [k, src[k]]),
      );
    }
    return v;
  });
}

export const sameContent = (a: unknown, b: unknown): boolean =>
  canonicalJson(a) === canonicalJson(b);

export interface IdMaps {
  libraryItems: Readonly<Record<Id, Id>>;
  materials: Readonly<Record<Id, Id>>;
}

const mapped = (map: Readonly<Record<Id, Id>>, id: Id): Id | undefined =>
  Object.hasOwn(map, id) ? map[id] : undefined;

/** The item with every part material renamed through `materials`. */
export function remapLibraryItem(
  item: LibraryItem,
  materials: Readonly<Record<Id, Id>>,
): LibraryItem {
  return produce(item, (d) => {
    for (const part of d.parts) {
      const to = part.materialId && mapped(materials, part.materialId);
      if (to) part.materialId = to;
    }
  });
}

/**
 * The project with every reference renamed through the maps: part, floor, wall-face and ceiling
 * materials, and the library item of each placed copy.
 */
export function remapProject(project: Project, maps: IdMaps): Project {
  const mat = (id: Id | undefined) => (id ? mapped(maps.materials, id) : undefined);
  return produce(project, (d) => {
    for (const part of Object.values(d.parts)) {
      const to = mat(part.materialId);
      if (to) part.materialId = to;
    }
    for (const v of Object.values(d.variants)) {
      const floor = mat(v.floorMaterialId);
      if (floor) v.floorMaterialId = floor;
      for (const [key, id] of Object.entries(v.faceMaterials)) {
        const to = mat(id);
        if (to) v.faceMaterials[key] = to;
      }
    }
    for (const c of Object.values(d.ceilings)) {
      const to = mat(c.materialId);
      if (to) c.materialId = to;
    }
    for (const o of Object.values(d.objects)) {
      const to = o.libraryItemId && mapped(maps.libraryItems, o.libraryItemId);
      if (to) o.libraryItemId = to;
    }
  });
}

export interface ImportInput {
  project: Project;
  items: readonly LibraryItem[];
  materials: readonly Material[];
}
/** What the database holds under the imported ids (raw rows, compared as they are). */
export interface ExistingRows {
  items: ReadonlyMap<Id, unknown>;
  materials: ReadonlyMap<Id, unknown>;
  projectIdTaken: boolean;
}
export interface ImportPlan {
  /** The project to store, with every reference remapped and possibly a fresh id. */
  project: Project;
  /** Items and materials to write; identical ones that are stored already are left out. */
  items: LibraryItem[];
  materials: Material[];
  /** Old id to fresh id for items and materials that clashed with different stored content. */
  maps: IdMaps;
  projectIdChanged: boolean;
}

/**
 * Decides how an imported project joins the database. A material or library item whose id is
 * free is written as it is; one whose id holds identical content is skipped; one whose id holds
 * different content is written under a fresh id, and every reference to it is remapped.
 * Materials go first, so an item is compared with its materials already remapped. The project
 * keeps its id unless a stored project has it.
 */
export function planImport(
  input: ImportInput,
  existing: ExistingRows,
  makeId: () => Id = newId,
): ImportPlan {
  const taken = new Set<Id>([
    ...existing.items.keys(),
    ...existing.materials.keys(),
    ...input.items.map((i) => i.id),
    ...input.materials.map((m) => m.id),
    input.project.id,
  ]);
  const fresh = (): Id => {
    let id = makeId();
    while (taken.has(id)) id = makeId();
    taken.add(id);
    return id;
  };

  const materialMap: Record<Id, Id> = {};
  const materials: Material[] = [];
  for (const m of input.materials) {
    const stored = existing.materials.get(m.id);
    if (stored === undefined) materials.push(m);
    else if (!sameContent(stored, m)) {
      materialMap[m.id] = fresh();
      materials.push({ ...m, id: materialMap[m.id]! });
    }
  }

  const itemMap: Record<Id, Id> = {};
  const items: LibraryItem[] = [];
  for (const raw of input.items) {
    const item = remapLibraryItem(raw, materialMap);
    const stored = existing.items.get(item.id);
    if (stored === undefined) items.push(item);
    else if (!sameContent(stored, item)) {
      itemMap[item.id] = fresh();
      items.push({ ...item, id: itemMap[item.id]! });
    }
  }

  const maps = { libraryItems: itemMap, materials: materialMap };
  let project = remapProject(input.project, maps);
  if (existing.projectIdTaken) {
    const id = fresh();
    project = produce(project, (d) => {
      d.id = id;
    });
  }
  return { project, items, materials, maps, projectIdChanged: existing.projectIdTaken };
}
