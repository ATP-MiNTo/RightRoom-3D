export class NewerSchemaError extends Error {
  constructor(found: number, supported: number) {
    super(
      `This project was saved by a newer version of the app (schema ${found}, this build reads up to ${supported}). Update the app to open it.`,
    );
    this.name = 'NewerSchemaError';
  }
}

export const CURRENT_SCHEMA_VERSION = 2;

/** What each kind put out at the old brightness 1, in lumens (schema 1 stored brightness 0 to 1). */
const V1_LUMENS: Record<string, number> = {
  ceiling: 1600,
  pendant: 500,
  wall: 600,
  floor: 1000,
  table: 450,
  spot: 250,
  strip: 800,
};

/**
 * 1 to 2: a lamp's `brightness` (0 to 1, a share of the kind's output) becomes `lumens`, the
 * output itself: `round(brightness * kind output)`, kept within 50 to 20000.
 */
function lightsToLumens(doc: unknown): unknown {
  const d: Record<string, unknown> = { ...(doc as Record<string, unknown>), schemaVersion: 2 };
  const lights = d.lights;
  if (typeof lights !== 'object' || lights === null) return d;
  const out: Record<string, unknown> = {};
  for (const [id, raw] of Object.entries(lights)) {
    if (typeof raw !== 'object' || raw === null) {
      out[id] = raw;
      continue;
    }
    const { brightness, ...rest } = raw as Record<string, unknown>;
    const base = V1_LUMENS[String(rest.kind)] ?? V1_LUMENS.ceiling!;
    const share = typeof brightness === 'number' && Number.isFinite(brightness) ? brightness : 0.8;
    out[id] = { ...rest, lumens: Math.min(20000, Math.max(50, Math.round(share * base))) };
  }
  d.lights = out;
  return d;
}

/** Keyed by the version a migration upgrades from. */
export const migrations: Record<number, (doc: unknown) => unknown> = { 1: lightsToLumens };

export function migrateProject(
  raw: unknown,
  current: number = CURRENT_SCHEMA_VERSION,
  steps: Record<number, (doc: unknown) => unknown> = migrations,
): unknown {
  if (typeof raw !== 'object' || raw === null || !('schemaVersion' in raw)) {
    throw new Error('Not a project document: schemaVersion is missing');
  }
  let version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new Error(`Invalid schemaVersion ${String(version)}`);
  }
  if (version > current) throw new NewerSchemaError(version, current);
  let doc: unknown = raw;
  while (version < current) {
    const step = steps[version];
    if (!step) throw new Error(`No migration from schema ${version}`);
    doc = step(doc);
    version += 1;
  }
  return doc;
}
