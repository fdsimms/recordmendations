/**
 * What the person has been playing in Apple Music, read on the phone through MusicKit
 * (modules/apple-music). iPhone only: the web has no MusicKit, and a build made before the module
 * was added doesn't have it either, so `appleMusicAvailable` is false there and every screen
 * that offers this stays out of the way. Two separate switches sit on top of the permission iOS
 * asks for: "Suggest albums from my Apple Music" (this phone only, see `useSuggestFromMusic`) and
 * "Share what I'm playing" (a setting on the account, src/lib/listeningSync.ts).
 */
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { appleMusicNative, type AppleMusicStatus } from '../../modules/apple-music';
import { appleAlbumsFrom, HEAVY_ROTATION_PATH, mergeAlbums, RECENT_PLAYED_PATH } from '../../shared/appleMusic';
import type { ListeningAlbum } from '../../shared/types';
import { storage } from './storage';

export const appleMusicAvailable = Platform.OS === 'ios' && !!appleMusicNative;

export type MusicAccess = 'unavailable' | AppleMusicStatus;

/** Whether iOS has let this app read their music. Asks nothing. */
export function appleMusicAccess(): MusicAccess {
  return appleMusicAvailable ? appleMusicNative!.status() : 'unavailable';
}

/** Shows iOS's permission prompt the first time. */
export async function askAppleMusic(): Promise<MusicAccess> {
  if (!appleMusicAvailable) return 'unavailable';
  return appleMusicNative!.authorize();
}

export const DENIED_COPY = 'Apple Music is off for Recordmendations. Turn it on in the Settings app, under Recordmendations, then Media & Apple Music.';
export const NOTHING_COPY = "Apple Music didn't show any albums you've played lately. It only does that with an active Apple Music subscription.";

/**
 * The albums they play most, then the ones they played last, each once. Needs the permission already
 * granted. If one of Apple's two lists can't be read the other still counts; if neither can, this
 * throws a message written for a person.
 */
export async function playedAlbums(): Promise<ListeningAlbum[]> {
  if (appleMusicAccess() !== 'authorized') throw new Error(DENIED_COPY);
  const [heavy, recent] = await Promise.allSettled([appleMusicNative!.fetch(HEAVY_ROTATION_PATH), appleMusicNative!.fetch(RECENT_PLAYED_PATH)]);
  if (heavy.status === 'rejected' && recent.status === 'rejected') throw new Error("Couldn't read what you've played from Apple Music. Check your connection and try again.");
  return mergeAlbums([heavy.status === 'fulfilled' ? appleAlbumsFrom(heavy.value) : [], recent.status === 'fulfilled' ? appleAlbumsFrom(recent.value) : []]);
}

// ==== The switch for suggestions, kept on this phone ====

const SUGGEST_KEY = 'suggestFromAppleMusic';

/** Whether Send suggests albums from their Apple Music. Off until they turn it on, and only on this phone. */
export function useSuggestFromMusic(): [boolean | null, (on: boolean) => Promise<void>] {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    void storage.get(SUGGEST_KEY).then((v) => setOn(v === '1'));
  }, []);
  const set = useCallback(async (next: boolean) => {
    setOn(next);
    await (next ? storage.set(SUGGEST_KEY, '1') : storage.remove(SUGGEST_KEY));
  }, []);
  return [on, set];
}
