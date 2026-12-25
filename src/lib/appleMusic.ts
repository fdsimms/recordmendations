/**
 * What the person has been playing in Apple Music, read on the phone through MusicKit, and playing
 * an album in the app (modules/apple-music). iPhone only: the web has no MusicKit, and a build made before the module
 * was added doesn't have it either, so `appleMusicAvailable` is false there and every screen
 * that offers this stays out of the way. Two separate switches sit on top of the permission iOS
 * asks for: "Suggest albums from my Apple Music" (this phone only, see `useSuggestFromMusic`) and
 * "Share what I'm playing" (a setting on the account, src/lib/listeningSync.ts).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { appleMusicNative, type AppleMusicPlayerState } from '../../modules/apple-music';
import { appleAlbumsFrom, HEAVY_ROTATION_PATH, mergeAlbums, RECENT_PLAYED_PATH, type MusicAccess } from '../../shared/appleMusic';
import { startPlaying } from '../../shared/startPlaying';
import type { ListeningAlbum } from '../../shared/types';
import { type AppleNowPlaying, appleNowPlaying, appleStarting, setAppleNowPlaying, setAppleStarting } from './appleNowPlaying';
import { storage } from './storage';

export const appleMusicAvailable = Platform.OS === 'ios' && !!appleMusicNative;

export type { MusicAccess };

/** Whether iOS has let this app read their music. Asks nothing. */
export function appleMusicAccess(): MusicAccess {
  return appleMusicAvailable ? appleMusicNative!.status() : 'unavailable';
}

const accessListeners = new Set<() => void>();

/** Shows iOS's permission prompt the first time. Every screen reading `useAppleAccess` hears the answer. */
export async function askAppleMusic(): Promise<MusicAccess> {
  if (!appleMusicAvailable) return 'unavailable';
  const access = await appleMusicNative!.authorize();
  accessListeners.forEach((l) => l());
  return access;
}

/** `appleMusicAccess`, kept current: the pick's player and its track list both read it, and either can be the one that asks. */
export function useAppleAccess(): MusicAccess {
  const [access, setAccess] = useState<MusicAccess>(appleMusicAccess);
  useEffect(() => {
    const l = () => setAccess(appleMusicAccess());
    accessListeners.add(l);
    l();
    return () => void accessListeners.delete(l);
  }, []);
  return access;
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

/** Where the player is now, or null when that can't be read. */
export function readAppleMusic(): AppleMusicPlayerState | null {
  try {
    return appleMusicAvailable && appleMusicAccess() === 'authorized' ? appleMusicNative!.playerState() : null;
  } catch {
    return null;
  }
}

// ==== Playing an album in the app ====

/** Counts starts, pauses and stops, so a start that is still being checked knows when it's no longer wanted. */
let asked = 0;

/** Plays the album (an Apple Music catalog id) from its track `index`, `at` seconds into it, replacing what was queued. Throws if Apple Music won't play it, as it won't without a subscription. */
async function playAppleAlbum(albumId: string, index: number, at: number): Promise<void> {
  if (appleMusicAccess() !== 'authorized') throw new Error(DENIED_COPY);
  const mine = ++asked;
  await startPlaying({
    start: async () => {
      await appleMusicNative!.playAlbum(albumId, index, at);
      // A player that wasn't ready to be moved starts the song from the top: move it now that it's playing.
      if (at > 2 && appleMusicNative!.playerState().position < at - 2) appleMusicNative!.seek(at);
    },
    read: () => {
      const s = appleMusicNative!.playerState();
      return { playing: s.playing && s.albumId === albumId, position: s.position };
    },
    wanted: () => mine === asked,
    wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  });
}

/** Plays a pick's album, from its track `index` and `at` seconds into it, and says whose it is once it's going. Throws as `playAppleAlbum` does. */
export async function playPickAlbum(album: AppleNowPlaying, index = 0, at = 0): Promise<void> {
  const last = appleNowPlaying();
  // From here on the last album isn't what's playing. While it was still named, the bar took the change of album for the music ending, and stopped it.
  setAppleStarting(album);
  try {
    await playAppleAlbum(album.albumId, index, at);
    // Something else may have been started, or this stopped, while it was on its way.
    if (appleStarting() === album) setAppleNowPlaying(album);
  } catch (e) {
    // It may not have got as far as taking the last album off.
    if (appleStarting() === album) setAppleNowPlaying(last && readAppleMusic()?.albumId === last.albumId ? last : null);
    throw e;
  }
}

/**
 * Tells Apple Music what to go straight on to after the album that's on, so it carries on with the phone
 * locked, when nothing here is running. Answers with the ones it will play. None when it can't (a build made
 * before it could): then the next one is started from here when this one ends.
 */
export async function queueAppleAlbums(albumIds: string[]): Promise<string[]> {
  try {
    return (await appleMusicNative?.setNext?.(albumIds)) ?? [];
  } catch {
    return [];
  }
}

/** When the person last pressed Next here, which on the last song is the end of the album. */
let skippedAt = 0;
export const justSkipped = () => Date.now() - skippedAt < 3000;

export const resumeAppleMusic = () => appleMusicNative!.resume();
// Skipping or moving in the song moves its clock too, so a start still being checked is dropped.
export const skipAppleMusic = (by: 1 | -1) => {
  asked++;
  skippedAt = by > 0 ? Date.now() : 0;
  return appleMusicNative!.skip(by);
};
export const seekAppleMusic = (seconds: number) => {
  asked++;
  appleMusicNative!.seek(seconds);
};

/** Pauses Apple Music if it is playing. Safe to call anywhere: it does nothing without the module. */
export function pauseAppleMusic() {
  asked++;
  try {
    if (appleMusicAvailable && appleMusicAccess() === 'authorized') appleMusicNative!.pause();
  } catch {
    // Nothing to pause.
  }
}

/** Stops Apple Music and forgets which album it was for, taking its bar away. Safe to call anywhere. */
export function stopAppleMusic() {
  asked++;
  try {
    if (appleMusicAvailable && appleMusicAccess() === 'authorized') appleMusicNative!.stop();
  } catch {
    // Nothing to stop.
  }
  setAppleNowPlaying(null);
}

/**
 * Where the app's Apple Music player is, while this is mounted. Null until it is known, and the
 * state is of whatever the player holds: `mine` says whether that is `albumId`, so a screen
 * only shows controls for its own album.
 */
export function useApplePlayer(albumId: string | null): (AppleMusicPlayerState & { mine: boolean }) | null {
  type Read = AppleMusicPlayerState & { mine: boolean; for: string };
  const [state, setState] = useState<Read | null>(null);
  const last = useRef('');
  useEffect(() => {
    if (!albumId || appleMusicAccess() !== 'authorized') return;
    const read = () => {
      try {
        const s = appleMusicNative!.playerState();
        const next: Read = { ...s, position: Math.floor(s.position), mine: s.albumId === albumId, for: albumId };
        const key = JSON.stringify(next);
        if (key !== last.current) {
          last.current = key;
          setState(next);
        }
      } catch {
        // The player isn't readable right now: keep what is shown.
      }
    };
    read();
    const t = setInterval(read, 500);
    return () => clearInterval(t);
  }, [albumId]);
  // A reading of another album (this hook's last one) says nothing about this one: wait for the first read.
  return state && state.for === albumId ? state : null;
}
