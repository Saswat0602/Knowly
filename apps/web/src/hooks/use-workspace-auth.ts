import * as React from 'react';
import { AuthSessionDTO } from '@knowly/shared';
import {
  fetchCurrentProfile,
  loginAccount,
  registerAccount,
  setStoredAuthToken,
} from '@/services/auth.service';

export type WorkspaceProfile = Omit<AuthSessionDTO, 'accessToken'>;

/**
 * Manages workspace authentication state (multi-tenant sign-in, registration, and sign-out).
 */
export function useWorkspaceAuth(onSessionChange: () => Promise<void>) {
  const [authProfile, setAuthProfile] = React.useState<WorkspaceProfile | null>(null);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    (async () => {
      const profile = await fetchCurrentProfile();
      if (active && profile) {
        setAuthProfile(profile);
        await onSessionChange();
      }
    })();
    return () => {
      active = false;
    };
  }, [onSessionChange]);

  const authenticate = React.useCallback(
    async (
      mode: 'login' | 'register',
      payload: { name: string; email: string; password: string; organizationName?: string },
    ): Promise<WorkspaceProfile | null> => {
      setAuthError(null);
      setIsSubmitting(true);
      try {
        const res =
          mode === 'register'
            ? await registerAccount({
                name: payload.name.trim(),
                email: payload.email.trim(),
                password: payload.password,
                organizationName: payload.organizationName?.trim() || undefined,
              })
            : await loginAccount({
                email: payload.email.trim(),
                password: payload.password,
              });

        if (res.error || !res.data) {
          setAuthError(res.error || 'Authentication failed');
          return null;
        }

        setStoredAuthToken(res.data.accessToken);
        const profile: WorkspaceProfile = {
          user: res.data.user,
          organization: res.data.organization,
        };
        setAuthProfile(profile);
        await onSessionChange();
        return profile;
      } finally {
        setIsSubmitting(false);
      }
    },
    [onSessionChange],
  );

  const logout = React.useCallback(async () => {
    setStoredAuthToken(null);
    setAuthProfile(null);
    await onSessionChange();
  }, [onSessionChange]);

  return {
    authProfile,
    authError,
    setAuthError,
    isSubmitting,
    authenticate,
    logout,
  };
}

