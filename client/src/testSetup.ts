import { vi } from 'vitest';

vi.stubGlobal('__DEV__', false);
vi.mock('expo-secure-store', () => {
  const values = new Map<string, string>();

  return {
    getItemAsync: vi.fn(async (key: string) => values.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => { values.set(key, value); }),
    deleteItemAsync: vi.fn(async (key: string) => { values.delete(key); }),
  };
});

vi.mock('expo-file-system', () => ({
  File: class MockFile {
    uri: string;

    constructor(uri: string) {
      this.uri = uri;
    }
  },
}));
