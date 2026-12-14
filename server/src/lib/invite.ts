import { createHmac, timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { config } from '../config.ts';
import { limitBase } from './limits.ts';

/**
 * Invite gate. With INVITE_CODE set, nothing but this page works until the visitor enters the
 * code; they then get an HttpOnly cookie holding an HMAC of it (never the code itself).
 * Changing INVITE_CODE signs everyone out.
 */
const COOKIE = 'hush_invite';
const YEAR_S = 365 * 24 * 3600;

const token = (): string => createHmac('sha256', config.inviteCode).update('hush-invite-v1').digest('hex');

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export const inviteEnabled = (): boolean => config.inviteCode.length > 0;

export function hasInvite(cookieHeader: string | undefined): boolean {
  if (!inviteEnabled()) return true;
  const v = readCookie(cookieHeader, COOKIE);
  return !!v && safeEqual(v, token());
}

/** Only same-site paths, so the form can't be used as an open redirect. */
export function safeNext(v: unknown): string {
  const s = typeof v === 'string' ? v : '';
  return s.startsWith('/') && !s.startsWith('//') && !s.startsWith('/\\') && !s.startsWith('/invite') ? s.slice(0, 300) : '/';
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function invitePage({ error, next }: { error?: string; next: string }): string {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0B0B0F"><meta name="robots" content="noindex">
<title>Hush — invite</title><link rel="icon" href="/icon.svg">
<style>
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{background:#0B0B0F;color:#F2F2F5;font:16px/1.5 Inter,system-ui,-apple-system,Segoe UI,sans-serif;display:grid;place-items:center;padding:24px}
.glow{position:fixed;inset:-20%;background:radial-gradient(circle at 50% 30%,rgba(140,120,255,.28),transparent 55%);pointer-events:none}
main{position:relative;width:100%;max-width:360px;text-align:center}
img{width:72px;height:72px}
h1{font-size:28px;margin:18px 0 6px;font-weight:600}
p{color:#8A8A99;margin:0 0 26px;font-size:15px}
input{width:100%;height:52px;border:0;border-radius:16px;background:#15151C;color:#F2F2F5;font-size:17px;text-align:center;letter-spacing:.08em;outline:none;padding:0 16px}
input:focus{background:#1d1d26}
button{margin-top:12px;width:100%;height:52px;border:0;border-radius:999px;background:#F2F2F5;color:#0B0B0F;font-size:16px;font-weight:600;cursor:pointer}
.err{color:#ffb4a8;font-size:14px;margin:14px 0 0;min-height:1em}
</style></head><body><div class="glow"></div>
<main>
<img src="/icon.svg" alt="">
<h1>Hush</h1>
<p>Ask the person who sent you the link for the invite code.</p>
<form method="post" action="/invite">
<input type="hidden" name="next" value="${esc(next)}">
<input name="code" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Invite code" placeholder="Invite code" autofocus required maxlength="200">
<button type="submit">Come in</button>
<p class="err" role="alert">${error ? esc(error) : ''}</p>
</form>
</main></body></html>`;
}

/** Invite attempts: slow enough that guessing a code isn't practical. */
const inviteLimit = rateLimit({
  ...limitBase,
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  handler: (_req, res) => {
    res.status(429).type('html').send(invitePage({ error: 'Too many tries. Wait a few minutes and try again.', next: '/' }));
  },
});

export const inviteRouter = express.Router();

inviteRouter.get('/invite', (req, res) => {
  const next = safeNext(req.query.next);
  if (hasInvite(req.headers.cookie)) return res.redirect(next);
  res.set('Cache-Control', 'no-store').type('html').send(invitePage({ next }));
});

inviteRouter.post('/invite', inviteLimit, express.urlencoded({ extended: false, limit: '4kb' }), (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const next = safeNext(body.next);
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!inviteEnabled()) return res.redirect(next);
  if (!safeEqual(code, config.inviteCode)) {
    return res.status(401).set('Cache-Control', 'no-store').type('html').send(invitePage({ error: "That code doesn't match.", next }));
  }
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(COOKIE, token(), { httpOnly: true, sameSite: 'lax', secure, maxAge: YEAR_S * 1000, path: '/' });
  res.redirect(303, next);
});

/** Blocks the API and pages without the cookie. Static files (JS, icons) stay public; they hold no data. */
export function inviteGate(req: Request, res: Response, next: NextFunction): void {
  if (hasInvite(req.headers.cookie)) return next();
  if (req.path.startsWith('/api/')) {
    res.status(401).json({ error: 'Invite code required', code: 'invite_required' });
    return;
  }
  const isPage = req.method === 'GET' && !/\.[a-z0-9]+$/i.test(req.path);
  if (isPage) return res.redirect(`/invite?next=${encodeURIComponent(req.originalUrl)}`);
  next();
}
