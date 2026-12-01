import * as SecureStore from 'expo-secure-store';

/** The session token, in the Keychain. (storage.web.ts keeps it in local storage.) */
export const storage = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
