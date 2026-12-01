import { storage } from './storage';

/** An invite opened before signing in, joined once they're through sign-in and the welcome screen. */
const KEY = 'rec.pendingInvite';
export const pendingInvite = {
  get: () => storage.get(KEY),
  set: (code: string) => storage.set(KEY, code),
  clear: () => storage.remove(KEY),
};
