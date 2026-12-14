import type { User } from '@hush/shared';

const KEY = 'hush:user';

export const AVATAR_COLORS = ['#9D8CFF', '#FF8FAB', '#7FD8BE', '#FFC56E', '#6EC1FF', '#F4A261', '#C3F584', '#E0A3FF'];

export function loadUser(): User | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as Partial<User>;
    return typeof u.id === 'string' && typeof u.name === 'string' && typeof u.avatarColor === 'string'
      ? { id: u.id, name: u.name, avatarColor: u.avatarColor, hasPin: u.hasPin === true }
      : null;
  } catch {
    return null;
  }
}

export function saveUser(user: User): void {
  localStorage.setItem(KEY, JSON.stringify(user));
}

/** Forget the account on this device (the library stays on the server, reachable with name + PIN). */
export function forgetUser(): void {
  localStorage.removeItem(KEY);
}

export function newUserId(): string {
  return crypto.randomUUID();
}
