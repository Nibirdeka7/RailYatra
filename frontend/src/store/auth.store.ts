import { create } from 'zustand';
import { authApi, type UserProfile } from '../api/auth.api';
import { setAccessToken } from '../api/client';

interface AuthState {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setSession: (user: UserProfile, accessToken?: string) => void;
  fetchProfile: () => Promise<UserProfile | null>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  setSession: (user, accessToken) => {
    if (accessToken) {
      setAccessToken(accessToken);
    }
    set({ user, isAuthenticated: true, isLoading: false });
  },

  fetchProfile: async () => {
    try {
      const user = await authApi.getProfile();
      set({ user, isAuthenticated: true, isLoading: false });
      return user;
    } catch {
      setAccessToken(null);
      set({ user: null, isAuthenticated: false, isLoading: false });
      return null;
    }
  },

  logout: () => {
    setAccessToken(null);
    set({ user: null, isAuthenticated: false, isLoading: false });
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('auth:logout', () => {
    useAuthStore.getState().logout();
  });
}
