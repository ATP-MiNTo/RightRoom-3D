// Shared by the update tests: a fake app behind the client, and the dialog calls jsdom lacks.
import { vi } from 'vitest';
import type { UpdateCommand, UpdateSnapshot } from '../update/update-client';

export const snapshot = (over: Partial<UpdateSnapshot> & { state?: string } = {}) => ({
  supported: true,
  installable: true,
  state: 'none',
  current: '0.5.1',
  latest: null,
  entries: [],
  mode: null,
  progress: null,
  whatsNew: null,
  ...over,
});

export const ENTRY = {
  version: '0.6.0',
  date: '2027-01-02',
  groups: [{ title: 'Added', items: ['A <b>bold</b> new thing.'] }],
};

/** Answers each command from `replies`; set them between steps. */
export function fakeApp() {
  const replies: Record<UpdateCommand, unknown> = {
    update_state: snapshot({ state: 'idle' }),
    update_check: snapshot(),
    update_download: true,
    update_defer: true,
    update_install: true,
    update_seen: null,
  };
  const invoke = vi.fn(async (command: UpdateCommand) => replies[command]);
  const count = (command: UpdateCommand) => invoke.mock.calls.filter(([c]) => c === command).length;
  return { replies, invoke, count };
}

export function stubDialog(): void {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
}
