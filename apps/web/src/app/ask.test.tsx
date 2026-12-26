import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubDialog } from '../test/updateFakes';
import { askConfirm, askText } from './ask';

beforeEach(stubDialog);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('in the browser', () => {
  it('asks with window.confirm and window.prompt, within the call', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Flat');
    const yes = askConfirm('Sure?');
    expect(confirm).toHaveBeenCalledWith('Sure?');
    const name = askText('Name', 'Home');
    expect(prompt).toHaveBeenCalledWith('Name', 'Home');
    expect(await yes).toBe(true);
    expect(await name).toBe('Flat');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('in the desktop app', () => {
  beforeEach(() => vi.stubGlobal('isTauri', true));

  it('confirms in a dialog that starts on Cancel and gives the focus back', async () => {
    const native = vi.spyOn(window, 'confirm');
    const trigger = document.body.appendChild(document.createElement('button'));
    trigger.focus();

    const yes = askConfirm('Delete it?');
    expect(await screen.findByRole('dialog', { name: 'Delete it?' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus());
    press('OK');
    expect(await yes).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();

    const no = askConfirm('Delete it?');
    await screen.findByRole('dialog');
    press('Cancel');
    expect(await no).toBe(false);
    expect(native).not.toHaveBeenCalled();
  });

  it('returns the typed text, or null when the dialog is closed', async () => {
    const name = askText('Project name', 'Home');
    const input = await screen.findByRole('textbox', { name: 'Project name' });
    expect(input).toHaveValue('Home');
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: 'Flat' } });
    fireEvent.submit(input.closest('form')!);
    expect(await name).toBe('Flat');

    const cancelled = askText('Project name', 'Home');
    const dialog = await screen.findByRole<HTMLDialogElement>('dialog');
    // what Escape ends in
    act(() => dialog.close());
    expect(await cancelled).toBeNull();
  });

  it('keeps keys from the window and answers a second question with no', async () => {
    const onKey = vi.fn();
    window.addEventListener('keydown', onKey);
    const first = askConfirm('One?');
    await screen.findByRole('dialog');
    fireEvent.keyDown(document.body, { key: 'Delete' });
    expect(onKey).not.toHaveBeenCalled();
    expect(await askConfirm('Two?')).toBe(false);
    expect(await askText('Three', '')).toBeNull();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    press('Cancel');
    await first;
    fireEvent.keyDown(document.body, { key: 'Delete' });
    expect(onKey).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', onKey);
  });
});
