import * as SecureStore from 'expo-secure-store';

/**
 * The session and settings, in the Keychain. Items live in the App Group's Keychain access group so
 * the share extension (targets/share/SharedSession.swift) can send an album as whoever is signed in:
 * the service and group here must match that file. A build without the App Group entitlement (one
 * made before plugins/withAppGroup.js) can't write to the group, so it falls back to the app's own
 * Keychain, and only the share extension goes without. (storage.web.ts is the web's version.)
 */
const APP_GROUP = 'group.com.fdsimms.recordmendations';
const SHARED = { keychainService: 'recordmendations.shared', accessGroup: APP_GROUP };

export const storage = {
  async get(key: string): Promise<string | null> {
    try {
      const shared = await SecureStore.getItemAsync(key, SHARED);
      if (shared !== null) return shared;
    } catch {
      // No App Group in this build: read the app's own Keychain below.
    }
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string) {
    try {
      await SecureStore.setItemAsync(key, value, SHARED);
    } catch {
      await SecureStore.setItemAsync(key, value);
    }
  },
  async remove(key: string) {
    await SecureStore.deleteItemAsync(key, SHARED).catch(() => undefined);
    await SecureStore.deleteItemAsync(key);
  },
};
