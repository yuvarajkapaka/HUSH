import { useSyncExternalStore } from 'react';

/** Wide screens (laptops, desktops, tablets in landscape) get the desktop layout; phones, in the app or a browser, get the mobile one. */
const QUERY = '(min-width: 1024px)';

const mql = typeof window !== 'undefined' ? window.matchMedia(QUERY) : null;

function subscribe(cb: () => void): () => void {
  mql?.addEventListener('change', cb);
  return () => mql?.removeEventListener('change', cb);
}

export const isDesktopNow = (): boolean => mql?.matches ?? false;

export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, isDesktopNow, () => false);
}
