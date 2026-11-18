import Dexie, { type EntityTable } from 'dexie';
import type { HistoryEntry, LibraryItem, Material } from '@rp/schema';

export interface ProjectRow {
  id: string;
  name: string;
  updatedAt: string;
  /** The Project document as JSON; validated with zod when read. */
  doc: unknown;
}
export interface AssetRow {
  hash: string;
  mime: string;
  bytes: number;
  data: ArrayBuffer;
}
export interface MetaRow {
  key: string;
  value: unknown;
}
export interface SnapshotRow {
  id: string;
  projectId: string;
  at: string;
  doc: unknown;
}

export class RoomPlannerDb extends Dexie {
  projects!: EntityTable<ProjectRow, 'id'>;
  assets!: EntityTable<AssetRow, 'hash'>;
  library!: EntityTable<LibraryItem, 'id'>;
  history!: Dexie.Table<HistoryEntry, [string, number]>;
  snapshots!: EntityTable<SnapshotRow, 'id'>;
  meta!: EntityTable<MetaRow, 'key'>;
  materials!: EntityTable<Material, 'id'>;

  constructor(name = 'room-planner') {
    super(name);
    this.version(1).stores({
      projects: 'id, updatedAt',
      assets: 'hash',
      library: 'id, category',
      history: '[projectId+seq]',
      snapshots: 'id',
      meta: 'key',
    });
    // Adds the library-global materials store; every version 1 store carries over unchanged.
    this.version(2).stores({ materials: 'id' });
  }
}

let shared: RoomPlannerDb | null = null;
export function getDb(): RoomPlannerDb {
  return (shared ??= new RoomPlannerDb());
}
export function setDbForTests(db: RoomPlannerDb | null): void {
  shared = db;
}
