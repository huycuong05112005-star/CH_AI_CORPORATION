import type { AuthSessionResponse, AuthUserProfile } from '@ch/contracts';
import { create } from 'zustand';

export type AuthStatus = 'initializing' | 'authenticated' | 'unauthenticated';

interface AuthStoreState {
  status: AuthStatus;
  accessToken: string | null;
  user: AuthUserProfile | null;
  setSession: (session: AuthSessionResponse) => void;
  setUser: (user: AuthUserProfile) => void;
  clearSession: () => void;
  hasPermission: (permission: string) => boolean;
}

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  status: 'initializing',
  accessToken: null,
  user: null,
  setSession: (session) =>
    set({
      status: 'authenticated',
      accessToken: session.accessToken,
      user: session.user
    }),
  setUser: (user) => set({ user }),
  clearSession: () =>
    set({
      status: 'unauthenticated',
      accessToken: null,
      user: null
    }),
  hasPermission: (permission) => {
    const user = get().user;
    if (!user) return false;
    return user.permissions.includes(permission);
  }
}));
