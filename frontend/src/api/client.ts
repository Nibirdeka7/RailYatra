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

let isRefreshing = false;
let failedQueue: Array<{ resolve: () => void; reject: (err: unknown) => void }> = [];

function processQueue(error: unknown): void {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error);
    else resolve();
  });
  failedQueue = [];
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
      !originalRequest.url?.includes('/auth/refresh')
    ) {
      if (isRefreshing) {
        return new Promise<void>((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(() => apiClient(originalRequest));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshRes = await axios.post<{ data?: { accessToken?: string } }>(
          `${API_BASE}/users/auth/refresh`,
          {},
          { withCredentials: true },
        );
        const newAccessToken = refreshRes.data?.data?.accessToken;
        if (newAccessToken) {
          setAccessToken(newAccessToken);
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        }
        processQueue(null);
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError);
        setAccessToken(null);
        window.dispatchEvent(new Event('auth:logout'));
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    const msg =
      error.response?.data?.message || error.response?.data?.error || error.message || 'Request failed';
    const enhanced: ApiError = new Error(msg);
    enhanced.status = error.response?.status;
    enhanced.code = error.response?.data?.error ?? error.response?.data?.code;
    enhanced.data = error.response?.data;
    return Promise.reject(enhanced);
  },
);

export default apiClient;
