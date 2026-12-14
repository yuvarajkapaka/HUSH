import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './http.ts';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

/** 4–6 digits: quick to type on a phone. Guessing is held back by the lockout and the invite gate. */
export const PIN_RE = /^\d{4,6}$/;

export function parsePin(v: unknown): string {
  if (typeof v !== 'string' || !PIN_RE.test(v)) throw new HttpError(400, 'Your PIN should be 4 to 6 digits.');
  return v;
}

/** How names are compared: case and extra spaces don't matter. */
export const nameKeyOf = (name: string): string => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(pin, salt, 32);
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export async function checkPin(pin: string, stored: string | null): Promise<boolean> {
  const parts = stored?.split('$');
  if (!parts || parts.length !== 3 || parts[0] !== 'scrypt') {
    // Same work either way, so timing doesn't reveal whether the name exists.
    await scryptAsync(pin, Buffer.alloc(16), 32);
    return false;
  }
  const expected = Buffer.from(parts[2] as string, 'base64url');
  const got = await scryptAsync(pin, Buffer.from(parts[1] as string, 'base64url'), expected.length);
  return timingSafeEqual(got, expected);
}

/** After this many wrong PINs in a row the account waits LOCK_MS before trying again. */
export const MAX_FAILS = 5;
export const LOCK_MS = 15 * 60_000;
