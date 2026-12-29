import { apiClient } from './client';
import type { UserRole } from '../utils/constants';

export interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface McpTokenSummary {
  id: string;
  name: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreatedMcpToken extends McpTokenSummary {
  token: string;
}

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
    const { data } = await apiClient.post<{
      data: { accessToken: string; refreshToken: string; user: UserProfile };
    }>('/users/auth/login', payload);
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
