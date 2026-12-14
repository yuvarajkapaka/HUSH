import type { IncomingMessage } from 'node:http';
import { ipKeyGenerator } from 'express-rate-limit';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * The real client address. Behind Cloudflare Tunnel every request arrives from cloudflared on
 * this machine, so the visitor's IP is in CF-Connecting-IP. That header is trusted only from
 * loopback — anyone connecting directly can't spoof it.
 */
export function clientIp(req: IncomingMessage): string {
  const remote = req.socket.remoteAddress ?? 'unknown';
  if (LOOPBACK.has(remote)) {
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf.length <= 64) return cf.trim();
  }
  return remote;
}

/** Rate-limit key: IPv6 addresses are grouped by /56 so one home can't rotate around limits. */
export const ipKey = (req: IncomingMessage): string => ipKeyGenerator(clientIp(req));
