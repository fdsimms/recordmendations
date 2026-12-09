/**
 * Sends the server what the person has been playing, only while "Share what I'm playing" is on, at
 * most about once a day. Turning the setting on sends it straight away (`syncListening`); turning it
 * off deletes it on the server (updateMe), so nothing here has to take anything back.
 */
import { useEffect } from 'react';
import { put } from './api';
import { appleMusicAccess, appleMusicAvailable, playedAlbums } from './appleMusic';
import { storage } from './storage';

const SYNCED_KEY = 'listeningSyncedAt';
const EVERY_MS = 20 * 3_600_000;

/** Reports now (or, unless `force`, only if it's been about a day). Never throws: a failure just waits for the next launch. */
export async function syncListening(force: boolean): Promise<boolean> {
  if (!appleMusicAvailable || appleMusicAccess() !== 'authorized') return false;
  try {
    if (!force) {
      const last = Number(new Date((await storage.get(SYNCED_KEY)) ?? 0));
      if (Date.now() - last < EVERY_MS) return false;
    }
    await put('/me/listening', { albums: await playedAlbums() });
    await storage.set(SYNCED_KEY, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}

/** Each launch, once signed in, reports if sharing is on. */
export function useListeningSync(ready: boolean, sharing: boolean) {
  useEffect(() => {
    if (ready && sharing) void syncListening(false);
  }, [ready, sharing]);
}
