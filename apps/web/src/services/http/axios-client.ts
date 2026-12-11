import axios, { AxiosError } from 'axios';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const AUTH_TOKEN_KEY = 'knowly_auth_token';

/** Reads stored JWT access token on client; returns null during SSR. */
export function getStoredAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Persists or clears the workspace JWT access token in browser storage. */
export function setStoredAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/** Extracts an HTTP status code from an unknown Axios failure. */
export function getAxiosStatus(err: unknown): number | undefined {
  if (axios.isAxiosError(err)) {
    return err.response?.status;
  }
  return undefined;
}

/** Extracts a human-readable message from an Axios error payload. */
export function getAxiosErrorMessage(err: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError(err)) {
    const axErr = err as AxiosError<{ message?: string | string[] }>;
    const msg = axErr.response?.data?.message;
    if (Array.isArray(msg)) return msg.join(', ');
    if (typeof msg === 'string' && msg.trim()) return msg;
    if (axErr.message) return axErr.message;
  }
  return err instanceof Error ? err.message : fallback;
}

/**
 * Shared Axios HTTP client configured with base URL, request auth injection,
 * multipart header normalization, and 401 token cleanup interceptors.
 */
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60_000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredAuthToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (getAxiosStatus(error) === 401 && getStoredAuthToken()) {
      setStoredAuthToken(null);
    }
    return Promise.reject(error);
  },
);

