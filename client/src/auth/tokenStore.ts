import * as SecureStore from 'expo-secure-store';

export interface BackendTokens {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_expires_in: number;
}

const TOKEN_KEY = 'plantcare.backend.tokens.v1';

export const loadTokens = async (): Promise<BackendTokens | null> => {
  const stored = await SecureStore.getItemAsync(TOKEN_KEY);
  if (!stored) return null;
  try {
    const value: unknown = JSON.parse(stored);
    if (
      typeof value === 'object' && value !== null
      && typeof (value as BackendTokens).access_token === 'string'
      && typeof (value as BackendTokens).refresh_token === 'string'
      && (value as BackendTokens).token_type === 'Bearer'
    ) return value as BackendTokens;
  } catch {
    // Invalid local token data is treated as a missing session.
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  return null;
};

export const saveTokens = (tokens: BackendTokens): Promise<void> =>
  SecureStore.setItemAsync(TOKEN_KEY, JSON.stringify(tokens));

export const clearTokens = (): Promise<void> => SecureStore.deleteItemAsync(TOKEN_KEY);
