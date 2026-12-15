import type { IncomingMessage } from 'node:http';
import { ipKeyGenerator } from 'express-rate-limit';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * The real client address. Behind Cloudflare Tunnel every request arrives from cloudflared on
 * this machine, so the visitor's IP is in CF-Connecting-IP. That header is trusted only from
 * loopback — anyone connecting directly can't spoof it.
 */
/** Cloud hosts where every request arrives through the host's own proxy (Hugging Face, Render). */
const ON_SPACES = !!process.env.SPACE_ID || !!process.env.RENDER;
const PRIVATE = /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:|fe80:|::ffff:(10|127|192\.168)\.)/i;

export function clientIp(req: IncomingMessage): string {
  const remote = req.socket.remoteAddress ?? 'unknown';
  // Hugging Face / Render: every request comes through their proxy, which appends the visitor's address
  // to X-Forwarded-For. Take the rightmost public entry: anything a visitor writes into the header
  // themselves sits further left, and private entries are Hugging Face's own hops.
  if (ON_SPACES) {
    const xff = req.headers['x-forwarded-for'];
    const hops = (Array.isArray(xff) ? xff.join(',') : (xff ?? '')).split(',').map((h) => h.trim()).filter(Boolean);
    for (let i = hops.length - 1; i >= 0; i--) {
      const hop = hops[i] ?? '';
      if (hop.length <= 64 && !PRIVATE.test(hop)) return hop;
    }
  }
  if (LOOPBACK.has(remote)) {
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf.length <= 64) return cf.trim();
  }
  return remote;
}

/** Rate-limit key: IPv6 addresses are grouped by /56 so one home can't rotate around limits. */
export const ipKey = (req: IncomingMessage): string => ipKeyGenerator(clientIp(req));
