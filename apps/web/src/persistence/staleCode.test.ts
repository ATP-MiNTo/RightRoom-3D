import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { RoomPlannerDb } from './db';
import { openProject } from './load';
import { createProject, listProjects } from './projects';

/**
 * A service worker can serve an older build for one page load after a newer build has already
 * upgraded the database (another tab, or a later visit before the update was taken). These tests
 * pin down what Dexie 4 does then, so the offline install does not need its own guard. See
 * docs/features/offline-install.md.
 */

/** A stand-in for a future build: every current store plus one more, one version higher. */
class FutureDb extends RoomPlannerDb {
  extras!: Dexie.Table<{ id: string }, string>;
  constructor(name: string) {
    super(name);
    this.version(3).stores({ extras: 'id' });
  }
}

let n = 0;
const names: string[] = [];
const open: Dexie[] = [];
const nextName = () => {
  const name = `stale-${n++}`;
  names.push(name);
  return name;
};
const track = <T extends Dexie>(db: T): T => {
  open.push(db);
  return db;
};

afterEach(async () => {
  vi.restoreAllMocks();
  for (const db of open.splice(0)) db.close();
  await Promise.all(names.splice(0).map((name) => Dexie.delete(name)));
});

describe('older code against a newer database', () => {
  it('opens a database a newer build upgraded, and reads and writes projects', async () => {
    const name = nextName();
    const future = track(new FutureDb(name));
    const { id } = await createProject(future, 'Drawn by the newer build');
    await future.extras.put({ id: 'x' });
    future.close();

    const old = track(new RoomPlannerDb(name));
    await old.open();
    // Dexie 4 opens the installed, higher version (Dexie stores verno x 10) instead of failing
    // with a VersionError, and keeps the stores it does not know
    expect(old.backendDB().version).toBe(30);
    expect(old.isOpen()).toBe(true);
    const opened = await openProject(old, id);
    expect(opened?.project.name).toBe('Drawn by the newer build');
    await createProject(old, 'Drawn by the older build');
    expect((await listProjects(old)).map((p) => p.name).sort()).toEqual([
      'Drawn by the newer build',
      'Drawn by the older build',
    ]);
    old.close();

    // the newer build still finds its own store and data afterwards
    const again = track(new FutureDb(name));
    expect(await again.extras.count()).toBe(1);
    expect(await again.projects.count()).toBe(2);
  });

  it('a project the older schema cannot read is refused, not overwritten', async () => {
    const name = nextName();
    const future = track(new FutureDb(name));
    const doc = { ...createEmptyProject('Newer schema'), schemaVersion: 99 };
    await future.projects.put({ id: doc.id, name: doc.name, updatedAt: '', doc });
    future.close();

    const old = track(new RoomPlannerDb(name));
    await expect(openProject(old, doc.id)).rejects.toThrow();
    const row = await old.projects.get(doc.id);
    expect((row?.doc as { schemaVersion: number }).schemaVersion).toBe(99);
  });

  it('an older tab still open does not block the newer build upgrading', async () => {
    const name = nextName();
    const old = track(new RoomPlannerDb(name));
    await createProject(old, 'Open in an older tab');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const future = track(new FutureDb(name));
    // Dexie closes the older connection on versionchange, so the upgrade is not blocked
    await future.open();
    expect(future.backendDB().version).toBe(30);
    const result = await createProject(old, 'Written after the upgrade').then(
      () => 'written',
      (e: Error) => e.name,
    );
    // and reopens the older one on its next call, at the installed version
    expect(result).toBe('written');
    expect(warn).toHaveBeenCalled();
    expect(await future.projects.count()).toBe(2);
  });
});
