/**
 * Reading from the server for a screen. Results are kept per path, so going back to a screen shows
 * what it had at once while it checks again. Every screen refetches when it comes into view, and
 * `invalidate()` after a change makes all of them refetch.
 */
import { useFocusEffect } from 'expo-router';
import { type SetStateAction, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { get, messageOf } from './api';

const cache = new Map<string, unknown>();
let version = 0;
const listeners = new Set<() => void>();

export function invalidate() {
  version++;
  listeners.forEach((l) => l());
}
export function clearCache() {
  cache.clear();
  invalidate();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | undefined>(() => (path ? (cache.get(path) as T | undefined) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const v = useSyncExternalStore(subscribe, () => version, () => version);
  const latest = useRef(path);
  latest.current = path;

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const fresh = await get<T>(path);
      cache.set(path, fresh);
      // The screen may have moved on to another path while this was loading.
      if (latest.current === path) {
        setData(fresh);
        setError(null);
      }
    } catch (e) {
      if (latest.current === path) setError(messageOf(e));
    } finally {
      if (latest.current === path) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    setData(path ? (cache.get(path) as T | undefined) : undefined);
    void load();
  }, [load, v, path]);

  // Coming back to a screen checks again; the first focus is the mount above, already loading.
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) void load();
      focusedOnce.current = true;
    }, [load]),
  );

  // A change the screen makes itself is kept too, one that comes back after the screen has closed included,
  // so opening it again doesn't show what was there before.
  const change = useCallback(
    (next: SetStateAction<T | undefined>) => {
      if (!path) return;
      const now = typeof next === 'function' ? (next as (was: T | undefined) => T | undefined)(cache.get(path) as T | undefined) : next;
      cache.set(path, now);
      if (latest.current === path) setData(now);
    },
    [path],
  );

  return { data, error, loading, reload: load, setData: change };
}
