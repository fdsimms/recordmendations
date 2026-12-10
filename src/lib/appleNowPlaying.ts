/**
 * Which pick's album the Apple Music player was started for, so the bar above the tabs (AppleMiniPlayer)
 * can name it and open its page: the native player only knows its current song. Set when an album
 * starts, cleared when Apple Music is stopped. Not saved: it describes what is playing right now.
 */
import { useSyncExternalStore } from 'react';

export interface AppleNowPlaying {
  recId: string;
  albumId: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
}

let current: AppleNowPlaying | null = null;
const listeners = new Set<() => void>();

export function setAppleNowPlaying(next: AppleNowPlaying | null) {
  current = next;
  listeners.forEach((l) => l());
}

export function useAppleNowPlaying(): AppleNowPlaying | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}
