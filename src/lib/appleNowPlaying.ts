/**
 * Which pick's album the Apple Music player was started for, so the bar above the tabs (AppleMiniPlayer)
 * can name it and open its page: the native player only knows its current song. Set when an album
 * starts, cleared when Apple Music is stopped, and moved along when it goes on to the next one in Up next.
 * Not saved: it describes what is playing right now. While an album is on its way it's `starting` instead:
 * finding it and getting it going takes a moment.
 */
import { useSyncExternalStore } from 'react';
import type { AppleAlbum } from '../../shared/upNext';

export type AppleNowPlaying = AppleAlbum;

interface State {
  now: AppleNowPlaying | null;
  starting: AppleNowPlaying | null;
}

let state: State = { now: null, starting: null };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};

/** Nothing else is on or on its way once this is, and with null nothing is at all. */
export const setAppleNowPlaying = (now: AppleNowPlaying | null) => set({ now, starting: null });
export const setAppleStarting = (starting: AppleNowPlaying) => set({ now: null, starting });
export const appleNowPlaying = () => state.now;
export const appleStarting = () => state.starting;

export const useAppleNowPlaying = () => useSyncExternalStore(subscribe, () => state.now, () => null);
export const useAppleStarting = () => useSyncExternalStore(subscribe, () => state.starting, () => null);
