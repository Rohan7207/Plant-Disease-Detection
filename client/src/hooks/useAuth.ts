import { authenticateLocalUser, LocalAuthError, registerLocalUser } from '../auth/localAuth';
import { Alert } from 'react-native';
import { useAuthContext } from '../context/AuthContext';
import { saveLocalUserData, savePreferredLanguage } from '../storage/userDataStore';
import type { PersistedUserData } from '../types/demo';

export function useAuth() {
  const auth = useAuthContext();

  const submitAuthForm = async (): Promise<PersistedUserData | null> => {
    const normalizedEmail = auth.authForm.email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (auth.authScreen === 'signup') {
      if (auth.authForm.fullName.trim().length < 2) {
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
      return auth.authScreen === 'signup'
        ? await registerLocalUser(auth.authForm.fullName, normalizedEmail, auth.authForm.password, auth.language)
        : await authenticateLocalUser(normalizedEmail, auth.authForm.password);
    } catch (error) {
      if (error instanceof LocalAuthError) {
        auth.setAuthError(error.reason === 'emailExists'
          ? auth.t('emailExists')
          : error.reason === 'invalidCredentials'
            ? auth.t('credentialsInvalid')
            : `${auth.t('accountStorageError')} ${error.message}`);
      } else {
        auth.setAuthError(error instanceof Error ? error.message : auth.t('accountStorageError'));
      }
      return null;
    } finally {
      auth.setAuthBusy(false);
    }
  };

  const signOut = async (data: PersistedUserData): Promise<boolean> => {
    try {
      await saveLocalUserData(data);
    } catch (error) {
      Alert.alert(
        auth.t('accountStorageError'),
        error instanceof Error ? error.message : auth.t('accountStorageError'),
      );
      return false;
    }

    try {
      await savePreferredLanguage(data.user.language);
    } catch (error) {
      auth.setAuthError(error instanceof Error ? error.message : auth.t('accountStorageError'));
    }

    auth.setCurrentUser(null);
    auth.setAuthScreen('welcome');
    auth.setAuthForm({ fullName: '', email: '', password: '', confirmPassword: '' });
    auth.setPersistenceError('');
    return true;
  };

  return { ...auth, submitAuthForm, signOut };
}
