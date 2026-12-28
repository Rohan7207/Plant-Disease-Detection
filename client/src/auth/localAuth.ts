import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { createInitialUserData } from '../data/demoData';
import type { DemoUser, LanguageCode, PersistedUserData } from '../types/demo';
import {
  createLocalUserData,
  findLocalAccount,
  loadLocalUserData,
  removeLocalUserData,
} from '../storage/userDataStore';

type AuthFailure = 'emailExists' | 'invalidCredentials' | 'storage';

interface PasswordVerifier {
  version: 1;
  salt: string;
  derivedKey: string;
  iterations: number;
}

export class LocalAuthError extends Error {
  constructor(readonly reason: AuthFailure, message: string) {
    super(message);
    this.name = 'LocalAuthError';
  }
}

const PASSWORD_ITERATIONS = 210_000;
const CREDENTIAL_KEY_PREFIX = 'plantcare.password.v1.';
const MAX_ACCEPTED_ITERATIONS = 1_000_000;

const measureAsync = async <T>(label: string, operation: () => Promise<T>): Promise<T> => {
  const startedAt = Date.now();
  try {
    return await operation();
  } finally {
    if (__DEV__) {
      console.info(`[auth-perf] ${label}: ${Date.now() - startedAt} ms`);
    }
  }
};

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

const derivePasswordKey = async (
  password: string,
  salt: string,
  iterations: number,
  flow: 'signup' | 'login',
): Promise<string> => {
  const key = await measureAsync(`${flow} PBKDF2`, () => pbkdf2Async(sha256, password, salt, {
    c: iterations,
    dkLen: 32,
    asyncTick: 10,
  }));
  return toHex(key);
};

const credentialsKey = (userId: string): string => `${CREDENTIAL_KEY_PREFIX}${userId}`;

const isPasswordVerifier = (value: unknown): value is PasswordVerifier => {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return record.version === 1
    && typeof record.salt === 'string'
    && typeof record.derivedKey === 'string'
    && typeof record.iterations === 'number'
    && Number.isInteger(record.iterations)
    && record.iterations > 0
    && record.iterations <= MAX_ACCEPTED_ITERATIONS;
};

const hasSameKey = (expected: string, actual: string): boolean => {
  if (expected.length !== actual.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ actual.charCodeAt(index);
  }
  return difference === 0;
};

const makeVerifier = async (password: string): Promise<PasswordVerifier> => {
  const saltBytes = await measureAsync('signup random salt', () => Crypto.getRandomBytesAsync(16));
  const salt = toHex(saltBytes);
  return {
    version: 1,
    salt,
    derivedKey: await derivePasswordKey(password, salt, PASSWORD_ITERATIONS, 'signup'),
    iterations: PASSWORD_ITERATIONS,
  };
};

export const registerLocalUser = async (
  fullName: string,
  email: string,
  password: string,
  language: LanguageCode,
): Promise<PersistedUserData> => {
  const normalizedEmail = email.trim().toLowerCase();
  const existingAccount = await measureAsync(
    'signup account lookup',
    () => findLocalAccount(normalizedEmail),
  );
  if (existingAccount) {
    throw new LocalAuthError('emailExists', 'An account already uses this email address.');
  }

  const user: DemoUser = {
    id: Crypto.randomUUID(),
    fullName: fullName.trim(),
    email: normalizedEmail,
    language,
    createdAt: new Date().toISOString(),
  };
  const verifier = await makeVerifier(password);
  const key = credentialsKey(user.id);

  await measureAsync('signup SecureStore setItemAsync', () =>
    SecureStore.setItemAsync(key, JSON.stringify(verifier)));
  const data = createInitialUserData(user);
  try {
    await measureAsync('signup local account data save', () => createLocalUserData(data));
  } catch (error) {
    const cleanupErrors: string[] = [];
    try {
      await measureAsync('signup rollback SecureStore deleteItemAsync', () =>
        SecureStore.deleteItemAsync(key));
    } catch (cleanupError) {
      cleanupErrors.push(cleanupError instanceof Error ? cleanupError.message : 'Credential cleanup failed');
    }
    try {
      removeLocalUserData(user.id);
    } catch (cleanupError) {
      cleanupErrors.push(cleanupError instanceof Error ? cleanupError.message : 'User-data cleanup failed');
    }
    if (cleanupErrors.length > 0) {
      const setupDetail = error instanceof Error ? error.message : 'Unknown account setup error';
      throw new LocalAuthError(
        'storage',
        `Account setup failed: ${setupDetail}. Cleanup also failed: ${cleanupErrors.join('; ')}`,
      );
    }
    throw error;
  }

  return data;
};

export const authenticateLocalUser = async (email: string, password: string): Promise<PersistedUserData> => {
  const user = await measureAsync('login account lookup', () => findLocalAccount(email));
  if (!user) {
    throw new LocalAuthError('invalidCredentials', 'Email or password is incorrect.');
  }

  const rawVerifier = await measureAsync('login SecureStore getItemAsync', () =>
    SecureStore.getItemAsync(credentialsKey(user.id)));
  if (!rawVerifier) {
    throw new LocalAuthError('invalidCredentials', 'Email or password is incorrect.');
  }

  let parsedVerifier: unknown;
  try {
    parsedVerifier = JSON.parse(rawVerifier) as unknown;
  } catch {
    throw new LocalAuthError('storage', 'The saved credential verifier is invalid.');
  }
  if (!isPasswordVerifier(parsedVerifier)) {
    throw new LocalAuthError('storage', 'The saved credential verifier is invalid.');
  }

  const attemptedKey = await derivePasswordKey(
    password,
    parsedVerifier.salt,
    parsedVerifier.iterations,
    'login',
  );
  if (!hasSameKey(parsedVerifier.derivedKey, attemptedKey)) {
    throw new LocalAuthError('invalidCredentials', 'Email or password is incorrect.');
  }

  return measureAsync('login user-data load', () => loadLocalUserData(user.id));
};
