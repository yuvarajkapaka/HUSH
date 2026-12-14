import { create } from 'zustand';
import type { User } from '@hush/shared';
import { loadUser, saveUser } from '../lib/user.ts';

interface UserState {
  user: User | null;
  setUser(user: User): void;
}

export const useUser = create<UserState>()((set) => ({
  user: loadUser(),
  setUser(user) {
    saveUser(user);
    set({ user });
  },
}));
