import { describe, expect, it } from 'vitest';
import { ENTRY, fakeApp, snapshot } from '../test/updateFakes';
import { createUpdateClient, parseUpdate, UNSUPPORTED } from './update-client';

const good = snapshot({
  state: 'downloading',
  latest: '0.6.0',
  entries: [ENTRY],
  mode: 'now',
  progress: { done: 5, total: null },
  whatsNew: { from: '0.5.0', entries: [ENTRY] },
});

describe('parseUpdate', () => {
  it('accepts a full snapshot and drops the current version', () => {
    const parsed = parseUpdate(good);
    expect(parsed).toMatchObject({ state: 'downloading', latest: '0.6.0', mode: 'now' });
    expect(parsed).not.toHaveProperty('current');
  });

  it('reads any unsupported answer as unsupported', () => {
    expect(parseUpdate({ supported: false })).toBe(UNSUPPORTED);
    expect(parseUpdate(snapshot({ supported: false }))).toBe(UNSUPPORTED);
  });

  it.each([
    ['not an object', null],
    ['an unknown key', { ...good, homebase: false }],
    ['an unknown state', { ...good, state: 'sleeping' }],
    ['a bad version', { ...good, latest: '1.0.0-rc1' }],
    ['no current version', { ...good, current: undefined }],
    ['a bad mode', { ...good, mode: 'later' }],
    ['negative progress', { ...good, progress: { done: -1, total: 5 } }],
    ['a bad date', { ...good, entries: [{ ...ENTRY, date: 'today' }] }],
    ['too many entries', { ...good, entries: Array.from({ length: 31 }, () => ENTRY) }],
    [
      'too long an item',
      { ...good, entries: [{ ...ENTRY, groups: [{ title: 'x', items: ['a'.repeat(601)] }] }] },
    ],
    ['bad notes of the installed update', { ...good, whatsNew: { from: 'x', entries: [] } }],
  ])('refuses %s', (_name, body) => {
    expect(parseUpdate(body)).toBeNull();
  });
});

describe('createUpdateClient', () => {
  it('answers null or false when a command fails or answers something else', async () => {
    const client = createUpdateClient(() => Promise.reject(new Error('gone')));
    expect(await client.state()).toBeNull();
    expect(await client.check()).toBeNull();
    expect(await client.install()).toBe(false);
    await expect(client.seen()).resolves.toBeUndefined();
    const app = fakeApp();
    app.replies.update_download = 'yes';
    expect(await createUpdateClient(app.invoke).download()).toBe(false);
  });
});
