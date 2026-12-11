import type { AuthSessionDTO } from '@knowly/shared';
import {
  apiClient,
  getAxiosErrorMessage,
  getStoredAuthToken,
  setStoredAuthToken,
} from './http/axios-client';

export { getStoredAuthToken, setStoredAuthToken };

export async function registerAccount(payload: {
  name: string;
  email: string;
  password: string;
  organizationName?: string;
}): Promise<{ data?: AuthSessionDTO; error?: string }> {
  try {
    const { data } = await apiClient.post<AuthSessionDTO>('/auth/register', payload);
    setStoredAuthToken(data.accessToken);
    return { data };
  } catch (err) {
    return { error: getAxiosErrorMessage(err, 'Registration failed') };
  }
}

export async function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<{ data?: AuthSessionDTO; error?: string }> {
  try {
    const { data } = await apiClient.post<AuthSessionDTO>('/auth/login', payload);
    setStoredAuthToken(data.accessToken);
    return { data };
  } catch (err) {
    return { error: getAxiosErrorMessage(err, 'Invalid credentials') };
  }
}

export async function fetchCurrentProfile(): Promise<Omit<AuthSessionDTO, 'accessToken'> | null> {
  if (!getStoredAuthToken()) return null;
  try {
    const { data } = await apiClient.get<Omit<AuthSessionDTO, 'accessToken'>>('/auth/me');
    return data;
  } catch {
    return null;
  }
}

