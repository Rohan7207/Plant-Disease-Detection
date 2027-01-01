import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  loadPreferredLanguage,
  savePreferredLanguage,
} from '../storage/userDataStore';
import { translations } from '../i18n/translations';
import { apiGet, setSessionExpiredHandler } from '../api/client';
import { loadTokens } from '../auth/tokenStore';
import type { DemoUser, LanguageCode } from '../types/demo';

export type AuthScreen = 'welcome' | 'login' | 'signup';
export type AuthFormValues = { fullName: string; email: string; password: string; confirmPassword: string };

interface AuthContextValue {
  authScreen: AuthScreen;
  setAuthScreen: (screen: AuthScreen) => void;
  currentUser: DemoUser | null;
  setCurrentUser: (user: DemoUser | null) => void;
  isAppReady: boolean;
  authBusy: boolean;
  setAuthBusy: (busy: boolean) => void;
  authError: string;
  setAuthError: (error: string) => void;
  authForm: AuthFormValues;
  setAuthForm: React.Dispatch<React.SetStateAction<AuthFormValues>>;
  language: LanguageCode;
  setLanguage: (language: LanguageCode) => void;
  chooseLanguage: (language: LanguageCode) => void;
  persistenceError: string;
  setPersistenceError: (error: string) => void;
  t: (key: string) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authScreen, setAuthScreen] = useState<AuthScreen>('welcome');
  const [currentUser, setCurrentUser] = useState<DemoUser | null>(null);
  const [isAppReady, setIsAppReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authForm, setAuthForm] = useState<AuthFormValues>({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [persistenceError, setPersistenceError] = useState('');
  const t = useCallback((key: string) => translations[language][key] ?? key, [language]);

  useEffect(() => setSessionExpiredHandler(() => {
    setCurrentUser(null);
    setAuthScreen('login');
    setAuthError(translations[language].sessionExpired);
  }), [language]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const savedLanguage = await loadPreferredLanguage();
        if (active) setLanguage(savedLanguage);
        const tokens = await loadTokens();
        if (!tokens) return;
        const response = await apiGet<{ user: {
          public_id: string;
          full_name: string;
          email: string;
          preferred_language: LanguageCode;
        } }>('/api/auth/me');
        if (active) {
          setCurrentUser({
            id: response.user.public_id,
            fullName: response.user.full_name,
            email: response.user.email,
            language: savedLanguage,
            createdAt: '',
          });
        }
      } catch (error) {
        if (active) {
          setAuthError(error instanceof Error ? error.message : translations.en.accountStorageError);
        }
      } finally {
        if (active) setIsAppReady(true);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const chooseLanguage = useCallback((code: LanguageCode) => {
    setLanguage(code);
    setAuthError('');
    if (currentUser) {
      setCurrentUser((user) => user ? { ...user, language: code } : user);
    }
    void savePreferredLanguage(code).catch((error: unknown) => {
      setAuthError(error instanceof Error ? error.message : translations[code].accountStorageError);
    });
  }, [currentUser]);

  const value = useMemo<AuthContextValue>(() => ({
    authScreen,
    setAuthScreen,
    currentUser,
    setCurrentUser,
    isAppReady,
    authBusy,
    setAuthBusy,
    authError,
    setAuthError,
    authForm,
    setAuthForm,
    language,
    setLanguage,
    chooseLanguage,
    persistenceError,
    setPersistenceError,
    t,
  }), [authBusy, authError, authForm, authScreen, chooseLanguage, currentUser, isAppReady, language, persistenceError, t]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthContext() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuthContext must be used inside AuthProvider.');
  }
  return context;
}
