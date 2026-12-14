import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { User } from '@hush/shared';
import { prisma } from '../db.ts';
import { HttpError } from '../lib/http.ts';
import { limitBase } from '../lib/limits.ts';
import { checkPin, hashPin, LOCK_MS, MAX_FAILS, nameKeyOf, parsePin } from '../lib/pin.ts';
import { requireUser, userIdOf } from '../lib/users.ts';
import { parseUser } from '../lib/validate.ts';

/**
 * Name + PIN accounts. A device is still identified by its user id (x-user-id); a PIN just lets you
 * get that id back on another phone or after reinstalling. Wrong PINs are limited per visitor
 * (rate limit) and per account (lockout).
 */
export const accountRouter = Router();

type Row = { id: string; name: string; avatarColor: string; pinHash: string | null };
const toUser = (u: Row): User => ({ id: u.id, name: u.name, avatarColor: u.avatarColor, hasPin: !!u.pinHash });

const TAKEN = 'Someone already uses that name with a PIN. Log in instead, or pick another name.';

/** Unique-index clash on nameKey: two PIN accounts can't share a name. */
const isNameClash = (e: unknown): boolean => (e as { code?: string })?.code === 'P2002';

const loginLimit = rateLimit({ ...limitBase, windowMs: 15 * 60_000, limit: 20, skipSuccessfulRequests: true });

/** Create or refresh this device's account. A new account may come with a PIN. */
accountRouter.post('/users', async (req, res) => {
  const u = parseUser(req.body);
  const pinRaw = (req.body as Record<string, unknown> | undefined)?.pin;
  const existing = await prisma.user.findUnique({ where: { id: u.id }, select: { pinHash: true } });
  try {
    if (!existing) {
      const pinHash = pinRaw === undefined ? null : await hashPin(parsePin(pinRaw));
      const created = await prisma.user.create({
        data: { ...u, pinHash, nameKey: pinHash ? nameKeyOf(u.name) : null },
      });
      return void res.json(toUser(created));
    }
    const updated = await prisma.user.update({
      where: { id: u.id },
      data: { name: u.name, avatarColor: u.avatarColor, ...(existing.pinHash ? { nameKey: nameKeyOf(u.name) } : {}) },
    });
    res.json(toUser(updated));
  } catch (e) {
    if (isNameClash(e)) throw new HttpError(409, TAKEN);
    throw e;
  }
});

/** Log in on this device with a name and PIN. */
accountRouter.post('/account/login', loginLimit, async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const name = typeof b.name === 'string' ? b.name.slice(0, 32) : '';
  const pin = typeof b.pin === 'string' ? b.pin.slice(0, 6) : '';
  const user = name ? await prisma.user.findUnique({ where: { nameKey: nameKeyOf(name) } }) : null;

  if (user?.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
    throw new HttpError(429, `Too many wrong PINs. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`);
  }
  const ok = await checkPin(pin, user?.pinHash ?? null);
  if (!user || !ok) {
    if (user) {
      const fails = user.pinFails + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: fails >= MAX_FAILS ? { pinFails: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } : { pinFails: fails },
      });
    }
    throw new HttpError(401, "That name and PIN don't match.");
  }
  if (user.pinFails || user.lockedUntil) await prisma.user.update({ where: { id: user.id }, data: { pinFails: 0, lockedUntil: null } });
  res.json(toUser(user));
});

/** Set or change this account's PIN. */
accountRouter.post('/account/pin', requireUser, async (req, res) => {
  const id = userIdOf(res);
  const pinHash = await hashPin(parsePin((req.body as Record<string, unknown> | undefined)?.pin));
  const user = await prisma.user.findUniqueOrThrow({ where: { id } });
  try {
    const updated = await prisma.user.update({
      where: { id },
      data: { pinHash, nameKey: nameKeyOf(user.name), pinFails: 0, lockedUntil: null },
    });
    res.json(toUser(updated));
  } catch (e) {
    if (isNameClash(e)) throw new HttpError(409, 'Someone already uses your name with a PIN. Change your name first, then set a PIN.');
    throw e;
  }
});
