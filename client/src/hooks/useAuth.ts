import { apiPost, ApiError } from '../api/client';
import { clearTokens, loadTokens, saveTokens, type BackendTokens } from '../auth/tokenStore';
import { useAuthContext } from '../context/AuthContext';
import { savePreferredLanguage } from '../storage/userDataStore';
import type { DemoUser, LanguageCode } from '../types/demo';

interface AuthResponse {
  user: {
    public_id: string;
    full_name: string;
    email: string;
    preferred_language?: LanguageCode;
  };
  tokens?: BackendTokens;
}

export function useAuth() {
  const auth = useAuthContext();

  const submitAuthForm = async (): Promise<DemoUser | null> => {
    const normalizedEmail = auth.authForm.email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (auth.authScreen === 'signup') {
      if (auth.authForm.fullName.trim().length < 1 || auth.authForm.fullName.trim().length > 100) {
        auth.setAuthError(auth.t('nameRequired'));
        return null;
      }
      if (!emailPattern.test(normalizedEmail)) {
        auth.setAuthError(auth.t('emailInvalid'));
        return null;
      }
      if (auth.authForm.password.length < 8) {
        auth.setAuthError(auth.t('passwordShort'));
        return null;
      }
      if (auth.authForm.password.length > 128) {
        auth.setAuthError(auth.t('passwordTooLong'));
        return null;
      }
      if (auth.authForm.password !== auth.authForm.confirmPassword) {
        auth.setAuthError(auth.t('passwordMismatch'));
        return null;
      }
    } else if (!emailPattern.test(normalizedEmail) || !auth.authForm.password) {
      auth.setAuthError(auth.t('requiredFields'));
      return null;
    }

    auth.setAuthBusy(true);
    auth.setAuthError('');
    try {
      if (auth.authScreen === 'signup') {
        await apiPost('/api/auth/register', {
          full_name: auth.authForm.fullName.trim(),
          email: normalizedEmail,
          password: auth.authForm.password,
          preferred_language: auth.language,
        }, false);
      }
      const response = await apiPost<AuthResponse>('/api/auth/login', {
        email: normalizedEmail,
        password: auth.authForm.password,
      }, false);
      if (!response.tokens) throw new Error('The login response did not include tokens.');
      await saveTokens(response.tokens);
      return {
        id: response.user.public_id,
        fullName: response.user.full_name,
        email: response.user.email,
        language: response.user.preferred_language ?? auth.language,
        createdAt: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        auth.setAuthError(auth.t('credentialsInvalid'));
      } else if (error instanceof ApiError && error.status === 409) {
        auth.setAuthError(auth.t('emailExists'));
      } else {
        auth.setAuthError(error instanceof Error ? error.message : auth.t('networkError'));
      }
      return null;
    } finally {
      auth.setAuthBusy(false);
    }
  };

  const signOut = async (): Promise<boolean> => {
    const tokens = await loadTokens();
    try {
      if (tokens?.refresh_token) {
        await apiPost('/api/auth/logout', { refresh_token: tokens.refresh_token }, false);
      }
    } catch (error) {
      auth.setAuthError(error instanceof Error ? error.message : auth.t('networkError'));
    } finally {
      await clearTokens();
    }
    await savePreferredLanguage(auth.language);
    auth.setCurrentUser(null);
    auth.setAuthScreen('welcome');
    auth.setAuthForm({ fullName: '', email: '', password: '', confirmPassword: '' });
    auth.setPersistenceError('');
    return true;
  };

  return { ...auth, submitAuthForm, signOut };
}
