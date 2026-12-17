import { useCallback, useEffect, useState } from 'react';
import { onServerAwake } from './serverWake.ts';

type State<T> = { status: 'loading'; data: T | null } | { status: 'done'; data: T } | { status: 'error'; data: T | null };

/** Loads data on mount (and when deps change); `reload` refetches while keeping old data visible. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): State<T> & { reload: () => void } {
  const [state, setState] = useState<State<T>>({ status: 'loading', data: null });
  const [nonce, setNonce] = useState(0);
  const run = useCallback(fn, deps);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ status: 'loading', data: s.data }));
    run().then(
      (data) => alive && setState({ status: 'done', data }),
      () => alive && setState((s) => ({ status: 'error', data: s.data })),
    );
    return () => {
      alive = false;
    };
  }, [run, nonce]);
  // Failed while the server was asleep: try again once it's up.
  const failed = state.status === 'error';
  useEffect(() => (failed ? onServerAwake(() => setNonce((n) => n + 1)) : undefined), [failed]);
  return { ...state, reload: () => setNonce((n) => n + 1) };
}
