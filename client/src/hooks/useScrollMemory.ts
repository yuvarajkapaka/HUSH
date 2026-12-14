import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const positions = new Map<string, number>();

/**
 * The app scrolls inside <main>, so the browser can't restore positions itself. New pages open at
 * the top; Back/Forward return to where you were. Instant on purpose: scrolling is not animated.
 */
export function useScrollMemory<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const location = useLocation();
  const nav = useNavigationType();
  const lastKey = useRef(location.key);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (lastKey.current !== location.key) positions.set(lastKey.current, el.scrollTop);
    lastKey.current = location.key;
    el.scrollTop = nav === 'POP' ? (positions.get(location.key) ?? 0) : 0;
  }, [location.key, nav]);

  return ref;
}
