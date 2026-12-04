import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import type {
  Batch,
  DemoUser,
  LanguageCode,
  Observation,
  PersistedUserData,
  Plant,
  PlantCategory,
} from '../types/demo';

interface AccountRegistry {
  version: 1;
  accounts: DemoUser[];
}

interface AppPreferences {
  version: 1;
  language: LanguageCode;
}

const rootDirectory = new Directory(Paths.document, 'plantcare-demo');
const accountsFile = new File(rootDirectory, 'accounts.json');
const preferencesFile = new File(rootDirectory, 'preferences.json');
const pendingWrites = new Map<string, Promise<void>>();
let pendingPreferenceWrite: Promise<void> | null = null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isLanguageCode = (value: unknown): value is LanguageCode =>
  value === 'en' || value === 'kn' || value === 'hi';

const isDemoUser = (value: unknown): value is DemoUser =>
  isRecord(value)
  && typeof value.id === 'string'
  && typeof value.fullName === 'string'
  && typeof value.email === 'string'
  && isLanguageCode(value.language)
  && typeof value.createdAt === 'string';

const isPlantCategory = (value: unknown): value is PlantCategory =>
  value === 'Vegetable' || value === 'Herb' || value === 'Fruit' || value === 'Houseplant';

const isPlant = (value: unknown): value is Plant =>
  isRecord(value)
  && typeof value.id === 'string'
  && typeof value.name === 'string'
  && typeof value.cropType === 'string'
  && typeof value.variety === 'string'
  && isPlantCategory(value.category)
  && typeof value.location === 'string'
  && typeof value.planted === 'string'
  && typeof value.emoji === 'string'
  && typeof value.color === 'string'
  && typeof value.status === 'string'
  && typeof value.water === 'string';

const isBatch = (value: unknown): value is Batch =>
  isRecord(value)
  && typeof value.id === 'string'
  && typeof value.name === 'string'
  && typeof value.crop === 'string'
  && typeof value.plantCount === 'number'
  && typeof value.location === 'string'
  && typeof value.area === 'string'
  && typeof value.planted === 'string'
  && typeof value.stage === 'string'
  && typeof value.emoji === 'string'
  && typeof value.color === 'string';

const isObservation = (value: unknown): value is Observation =>
  isRecord(value)
  && typeof value.id === 'string'
  && typeof value.crop === 'string'
  && typeof value.disease === 'string'
  && typeof value.time === 'string'
  && typeof value.date === 'string'
  && (value.status === 'Needs attention' || value.status === 'Looking healthy')
  && typeof value.confidence === 'number'
  && typeof value.emoji === 'string'
  && (value.imageUri === undefined || typeof value.imageUri === 'string');

const isPersistedUserData = (value: unknown): value is PersistedUserData =>
  isRecord(value)
  && isDemoUser(value.user)
  && Array.isArray(value.plants)
  && value.plants.every(isPlant)
  && Array.isArray(value.batches)
  && value.batches.every(isBatch)
  && Array.isArray(value.observations)
  && value.observations.every(isObservation)
  && typeof value.remindersEnabled === 'boolean';

const getUserDirectory = (userId: string) => new Directory(rootDirectory, 'users', userId);
const getUserDataFile = (userId: string) => new File(getUserDirectory(userId), 'garden.json');

const ensureRoot = () => {
  rootDirectory.create({ intermediates: true, idempotent: true });
};

const readJson = async (file: File, description: string): Promise<unknown> => {
  try {
    return JSON.parse(await file.text()) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown file error';
    throw new Error(`Could not read ${description}: ${detail}`);
  }
};

const writeJsonAtomically = async (file: File, value: unknown): Promise<void> => {
  file.parentDirectory.create({ intermediates: true, idempotent: true });
  const temporaryFile = new File(file.parentDirectory, `${file.name}.${Crypto.randomUUID()}.tmp`);
  temporaryFile.create({ overwrite: true });
  await temporaryFile.write(JSON.stringify(value));
  await temporaryFile.move(file, { overwrite: true });
};

const readAccountRegistry = async (): Promise<AccountRegistry> => {
  ensureRoot();
  if (!accountsFile.exists) {
    return { version: 1, accounts: [] };
  }

  const value = await readJson(accountsFile, 'local account registry');
  if (
    !isRecord(value)
    || value.version !== 1
    || !Array.isArray(value.accounts)
  ) {
    throw new Error('The local account registry has an unsupported or invalid format.');
  }
  const accounts = value.accounts.filter(isDemoUser);
  if (accounts.length !== value.accounts.length) {
    throw new Error('The local account registry contains an invalid account record.');
  }
  return { version: 1, accounts };
};

export const findLocalAccount = async (email: string): Promise<DemoUser | null> => {
  const registry = await readAccountRegistry();
  const normalizedEmail = email.trim().toLowerCase();
  return registry.accounts.find((account) => account.email === normalizedEmail) ?? null;
};

export const createLocalUserData = async (data: PersistedUserData): Promise<void> => {
  const registry = await readAccountRegistry();
  if (registry.accounts.some((account) => account.email === data.user.email)) {
    throw new Error('An account already uses this email address.');
  }

  const userDirectory = getUserDirectory(data.user.id);
  userDirectory.create({ intermediates: true, idempotent: true });
  await writeJsonAtomically(getUserDataFile(data.user.id), data);

  try {
    await writeJsonAtomically(accountsFile, {
      version: 1,
      accounts: [...registry.accounts, data.user],
    } satisfies AccountRegistry);
  } catch (error) {
    if (userDirectory.exists) {
      userDirectory.delete();
    }
    throw error;
  }
};

export const loadLocalUserData = async (userId: string): Promise<PersistedUserData> => {
  ensureRoot();
  const file = getUserDataFile(userId);
  if (!file.exists) {
    throw new Error('Saved demo account data is missing from this device.');
  }

  const value = await readJson(file, 'saved demo account data');
  if (!isPersistedUserData(value) || value.user.id !== userId) {
    throw new Error('Saved demo account data is invalid or belongs to a different account.');
  }
  return value;
};

const writeUserData = async (data: PersistedUserData): Promise<void> => {
  const directory = getUserDirectory(data.user.id);
  directory.create({ intermediates: true, idempotent: true });
  await writeJsonAtomically(getUserDataFile(data.user.id), data);
};

export const saveLocalUserData = async (data: PersistedUserData): Promise<void> => {
  const previousWrite = pendingWrites.get(data.user.id) ?? Promise.resolve();
  const currentWrite = previousWrite.then(
    () => writeUserData(data),
    () => writeUserData(data),
  );
  pendingWrites.set(data.user.id, currentWrite);

  try {
    await currentWrite;
  } finally {
    if (pendingWrites.get(data.user.id) === currentWrite) {
      pendingWrites.delete(data.user.id);
    }
  }
};

export const removeLocalUserData = (userId: string): void => {
  const directory = getUserDirectory(userId);
  if (directory.exists) {
    directory.delete();
  }
};

export const loadPreferredLanguage = async (): Promise<LanguageCode> => {
  ensureRoot();
  if (!preferencesFile.exists) {
    return 'en';
  }

  const value = await readJson(preferencesFile, 'app language preference');
  if (!isRecord(value) || value.version !== 1 || !isLanguageCode(value.language)) {
    throw new Error('The saved app language preference is invalid.');
  }
  return value.language;
};

export const savePreferredLanguage = async (language: LanguageCode): Promise<void> => {
  const writePreference = async () => {
    ensureRoot();
    const preferences: AppPreferences = { version: 1, language };
    await writeJsonAtomically(preferencesFile, preferences);
  };
  const previousWrite = pendingPreferenceWrite ?? Promise.resolve();
  const currentWrite = previousWrite.then(writePreference, writePreference);
  pendingPreferenceWrite = currentWrite;

  try {
    await currentWrite;
  } finally {
    if (pendingPreferenceWrite === currentWrite) {
      pendingPreferenceWrite = null;
    }
  }
};

export const persistScanImage = async (
  userId: string,
  sourceUri: string,
  mimeType?: string | null,
): Promise<string> => {
  const directory = new Directory(getUserDirectory(userId), 'scan-images');
  directory.create({ intermediates: true, idempotent: true });

  const mimeExtension = mimeType?.toLocaleLowerCase().split('/')[1];
  const sourceExtension = new File(sourceUri).extension.replace('.', '').toLocaleLowerCase();
  const extension = ['jpeg', 'jpg', 'png', 'webp'].includes(mimeExtension ?? '')
    ? mimeExtension
    : ['jpeg', 'jpg', 'png', 'webp'].includes(sourceExtension)
      ? sourceExtension
      : 'jpg';
  const destination = new File(directory, `scan-${Crypto.randomUUID()}.${extension}`);
  await new File(sourceUri).copy(destination);
  return destination.uri;
};
