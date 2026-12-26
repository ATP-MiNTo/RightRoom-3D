/** The desktop app's update commands and the strict check of what they answer. */

export type UpdateStateName =
  | 'idle'
  | 'checking'
  | 'none'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'deferred'
  | 'installing'
  | 'error';

/** When the download is meant to be installed: as soon as it is ready, or at the next start. */
export type UpdateMode = 'now' | 'next';

/** Bytes downloaded so far and the total, or `null` when the server did not say. */
export interface UpdateProgress {
  readonly done: number;
  readonly total: number | null;
}

export interface UpdateGroup {
  readonly title: string;
  readonly items: readonly string[];
}

export interface UpdateEntry {
  readonly version: string;
  /** `YYYY-MM-DD`, or '' when the release notes had none. */
  readonly date: string;
  readonly groups: readonly UpdateGroup[];
}

/** The notes of the update that was just installed, merged from the old version to this one. */
export interface UpdateWhatsNew {
  readonly from: string;
  readonly entries: readonly UpdateEntry[];
}

/** What `update_state` and `update_check` answer, after validation. */
export interface UpdateSnapshot {
  readonly supported: boolean;
  readonly installable: boolean;
  readonly state: UpdateStateName;
  readonly latest: string | null;
  readonly entries: readonly UpdateEntry[];
  readonly mode: UpdateMode | null;
  /** Only while downloading. */
  readonly progress: UpdateProgress | null;
  readonly whatsNew: UpdateWhatsNew | null;
}

/** The snapshot of a build that does not update itself (no updater config). */
export const UNSUPPORTED: UpdateSnapshot = {
  supported: false,
  installable: false,
  state: 'idle',
  latest: null,
  entries: [],
  mode: null,
  progress: null,
  whatsNew: null,
};

const STATES: ReadonlySet<string> = new Set<UpdateStateName>([
  'idle',
  'checking',
  'none',
  'available',
  'downloading',
  'ready',
  'deferred',
  'installing',
  'error',
]);
const KEYS = [
  'supported',
  'installable',
  'state',
  'current',
  'latest',
  'entries',
  'mode',
  'progress',
  'whatsNew',
];
/** No installer is anywhere near this size; it only bounds what the page believes. */
const MAX_BYTES = 1e13;
const VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;
const DATE = /^(?:\d{4}-\d{2}-\d{2})?$/;
const MAX_ENTRIES = 30;
const MAX_GROUPS = 8;
const MAX_ITEMS = 40;
const MAX_TITLE = 40;
const MAX_ITEM = 600;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((k) => keys.includes(k));
}

/** Every element parsed, or `null` when the list is too long or one of them is malformed. */
function parseList<T>(value: unknown, max: number, parse: (raw: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  const out: T[] = [];
  for (const raw of value as unknown[]) {
    const parsed = parse(raw);
    if (parsed === null) return null;
    out.push(parsed);
  }
  return out;
}

const parseText =
  (max: number) =>
  (value: unknown): string | null =>
    typeof value === 'string' && value.length > 0 && value.length <= max ? value : null;

function parseGroup(value: unknown): UpdateGroup | null {
  if (!isRecord(value)) return null;
  const title = parseText(MAX_TITLE)(value.title);
  const items = parseList(value.items, MAX_ITEMS, parseText(MAX_ITEM));
  return title === null || items === null ? null : { title, items };
}

function parseEntry(value: unknown): UpdateEntry | null {
  if (!isRecord(value) || typeof value.version !== 'string' || typeof value.date !== 'string') {
    return null;
  }
  if (!VERSION.test(value.version) || !DATE.test(value.date)) return null;
  const groups = parseList(value.groups, MAX_GROUPS, parseGroup);
  return groups === null ? null : { version: value.version, date: value.date, groups };
}

function parseByteCount(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_BYTES
    ? value
    : null;
}

/** `undefined` for a malformed value, `null` for none. */
function parseProgress(value: unknown): UpdateProgress | null | undefined {
  if (value === null) return null;
  if (!isRecord(value) || !onlyKeys(value, ['done', 'total'])) return undefined;
  const done = parseByteCount(value.done);
  if (done === null) return undefined;
  if (value.total === null) return { done, total: null };
  const total = parseByteCount(value.total);
  return total === null ? undefined : { done, total };
}

/** `undefined` for a malformed value, `null` for none. */
function parseWhatsNew(value: unknown): UpdateWhatsNew | null | undefined {
  if (value === null) return null;
  if (!isRecord(value) || !onlyKeys(value, ['from', 'entries'])) return undefined;
  if (typeof value.from !== 'string' || !VERSION.test(value.from)) return undefined;
  const entries = parseList(value.entries, MAX_ENTRIES, parseEntry);
  return entries === null ? undefined : { from: value.from, entries };
}

/** Checks an answer strictly before anything uses it. Anything malformed gives `null`. */
export function parseUpdate(body: unknown): UpdateSnapshot | null {
  if (!isRecord(body) || typeof body.supported !== 'boolean') return null;
  if (!body.supported) return UNSUPPORTED;
  if (!onlyKeys(body, KEYS) || typeof body.installable !== 'boolean') return null;
  if (typeof body.state !== 'string' || !STATES.has(body.state)) return null;
  if (typeof body.current !== 'string' || !VERSION.test(body.current)) return null;
  const latest = body.latest;
  if (latest !== null && (typeof latest !== 'string' || !VERSION.test(latest))) return null;
  const entries = parseList(body.entries, MAX_ENTRIES, parseEntry);
  if (entries === null) return null;
  const mode = body.mode;
  if (mode !== null && mode !== 'now' && mode !== 'next') return null;
  const progress = parseProgress(body.progress);
  const whatsNew = parseWhatsNew(body.whatsNew);
  if (progress === undefined || whatsNew === undefined) return null;
  return {
    supported: true,
    installable: body.installable,
    state: body.state as UpdateStateName,
    latest,
    entries,
    mode,
    progress,
    whatsNew,
  };
}

export type UpdateCommand =
  | 'update_state'
  | 'update_check'
  | 'update_download'
  | 'update_defer'
  | 'update_install'
  | 'update_seen';

/** Runs one app command. The app passes Tauri's `invoke`; tests pass a fake. */
export type Invoke = (command: UpdateCommand) => Promise<unknown>;

export interface UpdateClient {
  /** The state the app already has. Never starts a fetch. `null` on failure. */
  state(): Promise<UpdateSnapshot | null>;
  /** Runs or joins the one check. `null` on failure. */
  check(): Promise<UpdateSnapshot | null>;
  /** True when the app started the download. */
  download(): Promise<boolean>;
  /** True when the app started keeping the update for the next start. */
  defer(): Promise<boolean>;
  /** True when the app started the install. */
  install(): Promise<boolean>;
  /** Clears the what's-new notes. */
  seen(): Promise<void>;
}

export function createUpdateClient(invoke: Invoke): UpdateClient {
  const run = async (command: UpdateCommand): Promise<unknown> => {
    try {
      return await invoke(command);
    } catch {
      return null;
    }
  };
  const started = async (command: UpdateCommand) => (await run(command)) === true;
  return {
    state: async () => parseUpdate(await run('update_state')),
    check: async () => parseUpdate(await run('update_check')),
    download: () => started('update_download'),
    defer: () => started('update_defer'),
    install: () => started('update_install'),
    seen: async () => {
      await run('update_seen');
    },
  };
}
