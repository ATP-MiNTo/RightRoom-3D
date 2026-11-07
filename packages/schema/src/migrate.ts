export class NewerSchemaError extends Error {
  constructor(found: number, supported: number) {
    super(
      `This project was saved by a newer version of the app (schema ${found}, this build reads up to ${supported}). Update the app to open it.`,
    );
    this.name = 'NewerSchemaError';
  }
}

export const CURRENT_SCHEMA_VERSION = 1;

/** Keyed by the version a migration upgrades from. */
export const migrations: Record<number, (doc: unknown) => unknown> = {};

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
