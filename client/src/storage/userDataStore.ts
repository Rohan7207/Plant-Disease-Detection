import * as SecureStore from 'expo-secure-store';
import type { LanguageCode } from '../types/demo';

const LANGUAGE_KEY = 'plantcare.preference.language.v1';

const isLanguageCode = (value: string | null): value is LanguageCode =>
  value === 'en' || value === 'kn' || value === 'hi';

export const loadPreferredLanguage = async (): Promise<LanguageCode> => {
  const stored = await SecureStore.getItemAsync(LANGUAGE_KEY);
  if (isLanguageCode(stored)) return stored;
  if (stored) await SecureStore.deleteItemAsync(LANGUAGE_KEY);
  return 'en';
};

export const savePreferredLanguage = (language: LanguageCode): Promise<void> =>
  SecureStore.setItemAsync(LANGUAGE_KEY, language);
