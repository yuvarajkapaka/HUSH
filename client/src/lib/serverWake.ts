/** Sent when a sleeping server (Render's free plan) answers again, so screens that failed meanwhile can reload. */
const AWAKE = 'hush:server-awake';

export function announceServerAwake(): void {
  window.dispatchEvent(new Event(AWAKE));
}

/** Returns the unsubscribe function. */
export function onServerAwake(cb: () => void): () => void {
  window.addEventListener(AWAKE, cb);
  return () => window.removeEventListener(AWAKE, cb);
}
