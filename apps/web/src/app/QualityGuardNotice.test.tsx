import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { selectQuality, useUiStore } from '../store/uiStore';
import { GUARD_NOTICE_MS, QualityGuardNotice } from './QualityGuardNotice';

beforeEach(() => {
  localStorage.clear();
  useUiStore.setState({ quality: 3, qualityCap: null, guardNotice: null, guardOff: false });
});
afterEach(() => vi.useRealTimers());

describe('QualityGuardNotice', () => {
  it('shows nothing until the guard lowers the level', () => {
    render(<QualityGuardNotice />);
    expect(screen.queryByTestId('quality-guard-notice')).toBeNull();
    act(() => useUiStore.getState().lowerQuality());
    const notice = screen.getByRole('status');
    expect(notice).toHaveAttribute('data-testid', 'quality-guard-notice');
    expect(notice).toHaveTextContent('Quality lowered to 2 to keep the view smooth.');
    expect(screen.getByTestId('quality-guard-keep')).toHaveTextContent('Keep 3');
  });

  it('keeps the higher level for the session', () => {
    render(<QualityGuardNotice />);
    act(() => useUiStore.getState().lowerQuality());
    fireEvent.click(screen.getByTestId('quality-guard-keep'));
    expect(screen.queryByTestId('quality-guard-notice')).toBeNull();
    expect(selectQuality(useUiStore.getState())).toBe(3);
    expect(useUiStore.getState().guardOff).toBe(true);
  });

  it('can be dismissed, keeping the lowered level', () => {
    render(<QualityGuardNotice />);
    act(() => useUiStore.getState().lowerQuality());
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('quality-guard-notice')).toBeNull();
    expect(selectQuality(useUiStore.getState())).toBe(2);
  });

  it('hides by itself after a while', () => {
    vi.useFakeTimers();
    render(<QualityGuardNotice />);
    act(() => useUiStore.getState().lowerQuality());
    act(() => {
      vi.advanceTimersByTime(GUARD_NOTICE_MS - 1);
    });
    expect(screen.getByTestId('quality-guard-notice')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId('quality-guard-notice')).toBeNull();
    expect(selectQuality(useUiStore.getState())).toBe(2);
  });
});
