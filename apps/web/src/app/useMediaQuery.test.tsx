import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { PHONE_QUERY, useMediaQuery, usePhone } from './useMediaQuery';

type Listener = () => void;

/** A matchMedia stand-in whose match can be flipped from the test. */
function stubMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<Listener>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return matches;
    },
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  }));
  return {
    set: (next: boolean) => {
      matches = next;
      listeners.forEach((l) => l());
    },
    count: () => listeners.size,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('useMediaQuery', () => {
  it('is false where matchMedia is missing', () => {
    expect(typeof window.matchMedia).not.toBe('function');
    expect(renderHook(() => useMediaQuery('(max-width: 10px)')).result.current).toBe(false);
  });

  it('reads the current match and follows changes', () => {
    const media = stubMedia(true);
    const { result } = renderHook(() => useMediaQuery('(max-width: 10px)'));
    expect(result.current).toBe(true);
    act(() => media.set(false));
    expect(result.current).toBe(false);
  });

  it('stops listening on unmount', () => {
    const media = stubMedia(false);
    const { unmount } = renderHook(() => useMediaQuery('(max-width: 10px)'));
    expect(media.count()).toBe(1);
    unmount();
    expect(media.count()).toBe(0);
  });

  it('usePhone uses the 767 px query', () => {
    const queries: string[] = [];
    vi.stubGlobal('matchMedia', (query: string) => {
      queries.push(query);
      return {
        matches: true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
    });
    expect(renderHook(() => usePhone()).result.current).toBe(true);
    expect(queries).toContain(PHONE_QUERY);
    expect(PHONE_QUERY).toBe('(max-width: 767px)');
  });
});
