import { useCallback, useSyncExternalStore } from 'react';

/** Width at or below which the app is view-only (see layout.md). */
export const PHONE_QUERY = '(max-width: 767px)';

const supported = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/** Whether the media query matches now and as it changes; false where `matchMedia` is missing. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!supported()) return () => undefined;
      const mq = window.matchMedia(query);
      mq.addEventListener('change', notify);
      return () => mq.removeEventListener('change', notify);
    },
    [query],
  );
  const get = useCallback(() => supported() && window.matchMedia(query).matches, [query]);
  return useSyncExternalStore(subscribe, get, () => false);
}

export const usePhone = (): boolean => useMediaQuery(PHONE_QUERY);
