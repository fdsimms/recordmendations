/**
 * The album Apple Music just wouldn't play (no subscription), wherever it was tried: the record player,
 * the track list or the record on its page. The page then shows Apple's embedded player instead, until
 * it's closed.
 */
import { useSyncExternalStore } from 'react';

let refused: string | null = null;
const listeners = new Set<() => void>();

export function setAppleRefused(albumId: string | null) {
  refused = albumId;
  listeners.forEach((l) => l());
}

export function useAppleRefused(albumId: string | null): boolean {
  const now = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => refused,
    () => null,
  );
  return !!albumId && now === albumId;
}
