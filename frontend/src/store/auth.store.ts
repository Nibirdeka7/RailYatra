import { create } from 'zustand';
import { authApi } from '../api/auth.api';
import { setAccessToken } from '../api/client';
import type { UserProfile } from '../types/api';
import { useAssistantStore } from './assistant.store';
import { useBookingStore } from './booking.store';
import { useUiStore } from './ui.store';

function resetUserScopedStores(): void {
  useAssistantStore.getState().clearAllForLogout();
  useBookingStore.getState().reset();
  useUiStore.getState().closeAssistantDrawer();
}

interface AuthState {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setSession: (user: UserProfile, accessToken?: string) => void;
  updateUser: (user: UserProfile) => void;
  fetchProfile: () => Promise<UserProfile | null>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  setSession: (user, accessToken) => {
    const prev = get().user;
    if (prev && prev.id !== user.id) {
      resetUserScopedStores();
    }
    if (accessToken) {
      setAccessToken(accessToken);
    }
    set({ user, isAuthenticated: true, isLoading: false });
  },

  updateUser: (user) => set({ user }),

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
    resetUserScopedStores();
    set({ user: null, isAuthenticated: false, isLoading: false });
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('auth:logout', () => {
    useAuthStore.getState().logout();
  });
}
