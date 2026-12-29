import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';

export const API_BASE: string = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

export interface ApiError extends Error {
  status?: number;
  code?: string;
  data?: unknown;
}

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let inMemoryAccessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export const apiClient = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

let inFlightRefresh: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const refreshRes = await axios.post<{ data?: { accessToken?: string } }>(
        `${API_BASE}/users/auth/refresh`,
        {},
        { withCredentials: true },
      );
      const nextToken = refreshRes.data?.data?.accessToken ?? null;
      if (nextToken) {
        setAccessToken(nextToken);
      }
      return nextToken;
    } catch (refreshError) {
      setAccessToken(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('auth:logout'));
      }
      throw refreshError;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

apiClient.interceptors.response.use(
  (res) => res,
  async (error: AxiosError<{ message?: string; error?: string; code?: string }>) => {
    const originalRequest = error.config as RetryableConfig | undefined;

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/login') &&
      !originalRequest.url?.includes('/auth/refresh') &&
      !originalRequest.url?.includes('/auth/google-auth')
    ) {
      originalRequest._retry = true;
      try {
        const nextToken = await refreshAccessToken();
        if (nextToken) {
          originalRequest.headers.Authorization = `Bearer ${nextToken}`;
        }
        return apiClient(originalRequest);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }

    const msg =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message ||
      'Request failed';
    const enhanced: ApiError = new Error(msg);
    enhanced.status = error.response?.status;
    enhanced.code = error.response?.data?.error ?? error.response?.data?.code;
    enhanced.data = error.response?.data;
    return Promise.reject(enhanced);
  },
);

export default apiClient;
