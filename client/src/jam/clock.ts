import { EV } from '@hush/shared';
import type { JamSocket } from './socket.ts';

/**
 * Estimates server clock offset (serverNow ≈ Date.now() + offset).
 * Sends 5 pings and trusts the fastest round trip, which has the least queueing noise.
 */
export async function syncClock(socket: JamSocket, samples = 5): Promise<number> {
  let best: { rtt: number; offset: number } | null = null;
  for (let i = 0; i < samples; i++) {
    const t0 = Date.now();
    const serverTime = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('clock ping timed out')), 3000);
      socket.emit(EV.clockPing, t0, (st) => {
        clearTimeout(timer);
        resolve(st);
      });
    }).catch(() => null);
    const t1 = Date.now();
    if (serverTime === null) continue;
    const rtt = t1 - t0;
    const offset = serverTime + rtt / 2 - t1;
    if (!best || rtt < best.rtt) best = { rtt, offset };
  }
  return best?.offset ?? 0;
}
