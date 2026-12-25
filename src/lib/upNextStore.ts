/**
 * What's in Up next, for every screen that shows it. src/lib/upNext.tsx changes it and starts what's in
 * it; shared/upNext.ts has the rules. Here on its own, with nothing else imported, so the players can read
 * it too.
 */
import { useSyncExternalStore } from 'react';
import { EMPTY, type PlayedPick, type UpNextList, type UpNextPick } from '../../shared/upNext';

interface UpNextState extends UpNextList {
  /** The TV is on, which is what's playing then. */
  watching: boolean;
}

let state: UpNextState = { ...EMPTY, watching: false };
/** Every pick that has been in it, for going back to one. */
const known = new Map<string, UpNextPick>();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const set = (next: UpNextState) => {
  if (next === state) return;
  state = next;
  listeners.forEach((l) => l());
};

export const upNext = () => state;
export const useUpNext = () => useSyncExternalStore(subscribe, upNext, upNext);
export const knownPick = (recId: string) => known.get(recId);

/** Changes the list, from what it is now. */
export function changeUpNext(change: (list: UpNextList) => UpNextList) {
  const next = change(state);
  if (next === state) return;
  for (const p of next.items) known.set(p.recId, p);
  set({ ...state, items: next.items, played: next.played });
}

export const setWatching = (watching: boolean) => set(watching === state.watching ? state : { ...state, watching });

// ==== Something came to its end ====

const endings = new Set<(pick: PlayedPick | null) => void>();
/** An episode or a video played through. `pick` is what to add to "Just played": null for a video, which went there when it was started from the list, and whose own screen asks for a rating. */
export const pickEnded = (pick: PlayedPick | null) => endings.forEach((l) => l(pick));
export function onPickEnded(l: (pick: PlayedPick | null) => void) {
  endings.add(l);
  return () => void endings.delete(l);
}
