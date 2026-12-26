import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTRY, stubDialog } from '../test/updateFakes';
import type { UpdateController } from './update-controller';
import { UpdateDialog, WhatsNewDialog } from './UpdateDialog';
import { NOTICE_MS, UNSUPPORTED_NOTICE, UpdatePill } from './UpdatePill';
import { initialUpdateState, useUpdate } from './update-store';
import DailyCheckRow from './DailyCheckRow';
import { DailyCheckSlot, UpdateSlot } from './UpdateSlot';

const controller = {
  checkNow: vi.fn(),
  download: vi.fn(),
  defer: vi.fn(),
  install: vi.fn(),
  startCountdown: vi.fn(),
  cancelCountdown: vi.fn(),
  seen: vi.fn(),
};
const fake = controller as unknown as UpdateController;
const set = (s: Partial<ReturnType<typeof useUpdate.getState>>) => {
  void act(() => useUpdate.setState(s));
};
const button = (name: string) => screen.getByRole('button', { name, hidden: true });
const queryButton = (name: string) => screen.queryByRole('button', { name, hidden: true });
const offer = {
  supported: true,
  installable: true,
  state: 'available',
  latest: '0.6.0',
  entries: [ENTRY],
  dialogOpen: true,
} as const;

beforeAll(stubDialog);
beforeEach(() => {
  localStorage.clear();
  useUpdate.setState(initialUpdateState());
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());

describe('in the browser', () => {
  it('renders no update pill and no switch', () => {
    const { container } = render(
      <>
        <UpdateSlot />
        <DailyCheckSlot />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('UpdatePill', () => {
  it.each([
    [{}, 'Check for updates'],
    [{ state: 'checking' }, 'Checking…'],
    [{ flash: 'uptodate' }, 'Up to date'],
    [{ flash: 'failed' }, "Couldn't check"],
    [{ state: 'available' }, 'Update ready'],
    [{ state: 'ready' }, 'Update ready'],
    [{ state: 'ready', countdown: 3 }, 'Installing…'],
    [{ state: 'downloading', progress: { done: 42, total: 100 } }, 'Downloading 42%'],
    [{ state: 'deferred' }, 'Updates on next start'],
    [{ state: 'installing' }, 'Installing…'],
  ] as const)('shows %o as "%s"', (s, label) => {
    useUpdate.setState(s);
    render(<UpdatePill controller={fake} />);
    expect(screen.getByTestId('update-pill')).toHaveTextContent(label);
  });

  it('checks when quiet and opens the dialog when there is an update', () => {
    render(<UpdatePill controller={fake} />);
    fireEvent.click(screen.getByTestId('update-pill'));
    expect(controller.checkNow).toHaveBeenCalled();
    set({ state: 'available', latest: '0.6.0' });
    fireEvent.click(button('Update ready: version 0.6.0'));
    expect(useUpdate.getState().dialogOpen).toBe(true);
  });

  it('says why a build without updates does nothing', () => {
    vi.useFakeTimers();
    useUpdate.setState({ supported: false });
    render(<UpdatePill controller={fake} />);
    fireEvent.click(screen.getByTestId('update-pill'));
    expect(screen.getByRole('status')).toHaveTextContent(UNSUPPORTED_NOTICE);
    expect(controller.checkNow).not.toHaveBeenCalled();
    void act(() => {
      vi.advanceTimersByTime(NOTICE_MS);
    });
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('UpdateDialog', () => {
  it('offers the update with its notes as plain text', () => {
    useUpdate.setState(offer);
    render(<UpdateDialog controller={fake} />);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Update to v0.6.0');
    expect(screen.getByText('A <b>bold</b> new thing.')).toBeInTheDocument();
    expect(button('Update now')).toHaveFocus();
    fireEvent.click(button('Update now'));
    expect(controller.download).toHaveBeenCalled();
    fireEvent.click(button('Update on next start'));
    expect(controller.defer).toHaveBeenCalled();
    expect(useUpdate.getState().dialogOpen).toBe(false);
  });

  it('shows the progress with sizes and speed, and can be hidden', () => {
    useUpdate.setState({
      ...offer,
      state: 'downloading',
      mode: 'now',
      progress: { done: 3_100_000, total: 7_400_000 },
      speed: 1_200_000,
    });
    render(<UpdateDialog controller={fake} />);
    const bar = screen.getByRole('progressbar', { hidden: true });
    expect(bar).toHaveAttribute('aria-valuenow', '41');
    expect(bar).toHaveTextContent('Downloading 41%');
    expect(bar).toHaveTextContent('3.1 / 7.4 MB · 1.2 MB/s');
    fireEvent.click(button('Hide'));
    expect(useUpdate.getState().dialogOpen).toBe(false);
  });

  it('cannot be left during the countdown, only cancelled', () => {
    useUpdate.setState({ ...offer, state: 'ready', countdown: 5 });
    render(<UpdateDialog controller={fake} />);
    const dialog = screen.getByRole('dialog');
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    dialog.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    fireEvent.click(dialog);
    expect(useUpdate.getState().dialogOpen).toBe(true);
    const cancel = screen.getByText('Cancel update (5)').closest('button')!;
    expect(cancel).toHaveTextContent('Installing and restarting in 5…');
    fireEvent.click(cancel);
    expect(controller.cancelCountdown).toHaveBeenCalled();
  });

  it('closes on the backdrop and keeps keys from the app behind it', () => {
    useUpdate.setState(offer);
    render(<UpdateDialog controller={fake} />);
    const onKey = vi.fn();
    window.addEventListener('keydown', onKey);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Delete' });
    window.removeEventListener('keydown', onKey);
    expect(onKey).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('dialog'));
    expect(useUpdate.getState().dialogOpen).toBe(false);
  });

  it('offers the restart for a deferred update and shows a failure', () => {
    useUpdate.setState({ ...offer, state: 'deferred' });
    render(<UpdateDialog controller={fake} />);
    expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(
      'Downloaded. It installs the next time the app starts.',
    );
    fireEvent.click(button('Restart and update now'));
    expect(controller.install).toHaveBeenCalled();
    set({ message: 'The update did not finish. Try again.' });
    expect(screen.getByRole('status', { hidden: true })).toHaveTextContent('did not finish');
    set({ state: 'installing', message: '' });
    expect(button('Installing…')).toBeDisabled();
    expect(queryButton('Close')).toBeNull();
  });
});

describe('WhatsNewDialog and the daily switch', () => {
  it('shows the notes once and reports them seen on Close', () => {
    useUpdate.setState({ whatsNew: { from: '0.5.0', entries: [ENTRY] } });
    render(<WhatsNewDialog controller={fake} />);
    expect(screen.getByRole('dialog')).toHaveAccessibleName(`Updated to v${__APP_VERSION__}`);
    fireEvent.click(button('Close'));
    expect(controller.seen).toHaveBeenCalled();
  });

  it('stores the daily switch, and hides it until updates are supported', () => {
    render(<DailyCheckRow />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    set({ supported: true });
    const box = screen.getByRole('checkbox', { name: 'Check for updates daily' });
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(localStorage.getItem('rp.updateCheck')).toBe('false');
  });
});
