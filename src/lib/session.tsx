/**
 * Who is signed in. The session token is kept on the device (storage.ts) and the person's settings
 * (`me`) alongside it, so the app opens straight away without the network, then checks with the server.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Me } from '../../shared/types';
import { API_URL, ApiError, get, onSessionExpired, patch, post, setSession } from './api';
import { storage } from './storage';
import { clearCache } from './useApi';
import { currentPushToken } from './push';

const TOKEN = 'rec.session';
const ME = 'rec.me';
// Where the API is, for the share extension (targets/share/SharedSession.swift reads both).
const API = 'rec.apiUrl';

interface SessionState {
  status: 'loading' | 'signedOut' | 'signedIn';
  me: Me | null;
  signIn(session: string, me: Me): Promise<void>;
  signOut(): Promise<void>;
  /** Shown at once and put back if the server refuses it, unless `wait` (signing up, where the change is what closes the screen). */
  updateMe(changes: Partial<Me>, wait?: boolean): Promise<Me>;
  forget(): Promise<void>;
}

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<SessionState['status']>('loading');
  const [me, setMe] = useState<Me | null>(null);
  // Which change to `me` was the last one made: an answer to an earlier one doesn't have it yet.
  const lastChange = useRef(0);

  const forget = useCallback(async () => {
    setSession(null);
    await storage.remove(TOKEN);
    await storage.remove(ME);
    await storage.remove(API);
    clearCache();
    setMe(null);
    setStatus('signedOut');
  }, []);

  useEffect(() => {
    onSessionExpired(() => void forget());
    void (async () => {
      const token = await storage.get(TOKEN);
      if (!token) return setStatus('signedOut');
      setSession(token);
      // Each launch, in case this build talks to a different API than the one that signed in.
      void storage.set(API, API_URL);
      const saved = await storage.get(ME);
      if (saved) {
        setMe(JSON.parse(saved) as Me);
        setStatus('signedIn');
      }
      try {
        const fresh = await get<Me>('/me');
        setMe(fresh);
        setStatus('signedIn');
        await storage.set(ME, JSON.stringify(fresh));
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await forget();
        else if (!saved) setStatus('signedIn');
      }
    })();
  }, [forget]);

  const value = useMemo<SessionState>(
    () => ({
      status,
      me,
      forget,
      async signIn(session, m) {
        setSession(session);
        await storage.set(TOKEN, session);
        await storage.set(ME, JSON.stringify(m));
        await storage.set(API, API_URL);
        setMe(m);
        setStatus('signedIn');
      },
      async signOut() {
        try {
          await post('/auth/signout', { pushToken: currentPushToken() });
        } catch {
          // Signed out on this device either way.
        }
        await forget();
      },
      async updateMe(changes, wait = false) {
        const mine = ++lastChange.current;
        const was = me;
        if (!wait) setMe((now) => now && { ...now, ...changes });
        try {
          const fresh = await patch<Me>('/me', changes);
          if (mine === lastChange.current) {
            setMe(fresh);
            await storage.set(ME, JSON.stringify(fresh));
          }
          return fresh;
        } catch (e) {
          if (!wait && was) setMe((now) => now && putBack(now, changes, was));
          throw e;
        }
      },
    }),
    [status, me, forget],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** `now` without the `changes` that weren't saved, leaving alone anything changed again since. */
function putBack(now: Me, changes: Partial<Me>, was: Me): Me {
  const keys = (Object.keys(changes) as (keyof Me)[]).filter((k) => now[k] === changes[k]);
  return { ...now, ...Object.fromEntries(keys.map((k) => [k, was[k]])) };
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}

/** The signed-in person. Only for screens behind sign-in. */
export function useMe(): Me {
  return useSession().me!;
}
