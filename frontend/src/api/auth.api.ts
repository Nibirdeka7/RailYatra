import { apiClient } from './client';
import type {
  AuthSessionDto,
  CreatedMcpToken,
  McpTokenSummary,
  UserProfile,
} from '../types/api';

export const authApi = {
  sendOtp: async (payload: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
  }) => {
    const { data } = await apiClient.post<{ data: { otpSessionId: string } }>(
      '/users/auth/send-otp',
      payload,
    );
    return data.data;
  },

  verifyOtp: async (payload: { otp: string; otpSessionId: string }) => {
    const { data } = await apiClient.post<{ data: { user: UserProfile } }>(
      '/users/auth/verify-otp',
      payload,
    );
    return data.data.user;
  },

  login: async (payload: { email: string; password: string }) => {
    const { data } = await apiClient.post<{ data: AuthSessionDto }>('/users/auth/login', payload);
    return data.data;
  },

  googleAuth: async (idToken: string) => {
    const { data } = await apiClient.post<{ data: AuthSessionDto }>('/users/auth/google-auth', {
      idToken,
    });
    return data.data;
  },

  logout: async () => {
    await apiClient.post('/users/auth/logout', {});
  },

  getProfile: async () => {
    const { data } = await apiClient.get<{ data: { user: UserProfile } }>('/users/user/profile');
    return data.data.user;
  },

  updateProfile: async (payload: { firstName?: string; lastName?: string }) => {
    const { data } = await apiClient.patch<{ data: { user: UserProfile } }>(
      '/users/user/profile',
      payload,
    );
    return data.data.user;
  },

  deleteProfile: async () => {
    await apiClient.delete('/users/user/profile');
  },

  listMcpTokens: async () => {
    const { data } = await apiClient.get<{ data: McpTokenSummary[] }>('/users/user/mcp-tokens');
    return data.data;
  },

  createMcpToken: async (payload: { name: string; expiresInDays?: number }) => {
    const { data } = await apiClient.post<{ data: CreatedMcpToken }>(
      '/users/user/mcp-tokens',
      payload,
    );
    return data.data;
  },

  revokeMcpToken: async (id: string) => {
    await apiClient.delete(`/users/user/mcp-tokens/${id}`);
  },
};
