import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import { useProjectStore } from '../store/projectStore';
import { OFFLINE_READY_MS, PwaNotices, PwaUpdateLine } from './PwaNotices';
import { resetPwaForTests, startPwa, type RegisterSW } from './pwa';

const calls: string[] = [];
vi.mock('./bootstrap', () => ({
  flushSave: vi.fn(async () => {
    calls.push('flush');
  }),
}));

let options: RegisterSWOptions = {};
const update = vi.fn(async () => {
  calls.push('update');
});

beforeEach(async () => {
  calls.length = 0;
  update.mockClear();
  resetPwaForTests();
  Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true });
  const register: RegisterSW = (o) => {
    options = o;
    return update;
  };
  await startPwa({ prod: true, e2e: '' }, () => Promise.resolve(register));
  useProjectStore.setState({ saveStatus: 'saved' });
});
afterEach(() => {
  vi.useRealTimers();
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

describe('PwaNotices', () => {
  it('renders nothing until the service worker reports something', () => {
    const { container } = render(<PwaNotices />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the update notice; Reload saves first, then updates', async () => {
    render(<PwaNotices />);
    act(() => options.onNeedRefresh?.());
    const notice = screen.getByTestId('update-notice');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveTextContent('A new version is ready. Reload to update.');
    await act(async () => {
      fireEvent.click(screen.getByTestId('update-notice-reload'));
    });
    expect(calls).toEqual(['flush', 'update']);
    expect(update).toHaveBeenCalledWith(true);
  });

  it('does not reload when the save failed and says why', async () => {
    render(<PwaNotices />);
    act(() => options.onNeedRefresh?.());
    useProjectStore.setState({ saveStatus: 'error' });
    await act(async () => {
      fireEvent.click(screen.getByTestId('update-notice-reload'));
    });
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByTestId('update-notice')).toHaveTextContent(
      'your latest changes could not be saved, so the app did not reload',
    );
  });

  it('Dismiss hides the update notice for the session', () => {
    const { container } = render(<PwaNotices />);
    act(() => options.onNeedRefresh?.());
    fireEvent.click(screen.getByTestId('update-notice-dismiss'));
    expect(container).toBeEmptyDOMElement();
  });

  it('says once that the app is ready for offline use, then hides it', () => {
    vi.useFakeTimers();
    render(<PwaNotices />);
    act(() => options.onOfflineReady?.());
    const ready = screen.getByTestId('offline-ready');
    expect(ready).toHaveTextContent('App ready for offline use.');
    expect(ready).toHaveAttribute('role', 'status');
    act(() => {
      vi.advanceTimersByTime(OFFLINE_READY_MS - 1);
    });
    expect(screen.getByTestId('offline-ready')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId('offline-ready')).toBeNull();
  });
});

describe('PwaUpdateLine', () => {
  it('shows a short line with Reload on the phone only while an update waits', async () => {
    const { container } = render(<PwaUpdateLine />);
    expect(container).toBeEmptyDOMElement();
    act(() => options.onNeedRefresh?.());
    expect(screen.getByTestId('update-line')).toHaveTextContent('New version ready.');
    await act(async () => {
      fireEvent.click(screen.getByTestId('update-line-reload'));
    });
    expect(calls).toEqual(['flush', 'update']);
  });
});
