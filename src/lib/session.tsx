/**
 * Who is signed in. The session token is kept on the device (storage.ts) and the person's settings
 * (`me`) alongside it, so the app opens straight away without the network, then checks with the server.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Me } from '../../shared/types';
import { ApiError, get, onSessionExpired, patch, post, setSession } from './api';
import { storage } from './storage';
import { clearCache } from './useApi';
import { currentPushToken } from './push';

const TOKEN = 'rec.session';
const ME = 'rec.me';

interface SessionState {
  status: 'loading' | 'signedOut' | 'signedIn';
  me: Me | null;
  signIn(session: string, me: Me): Promise<void>;
  signOut(): Promise<void>;
  updateMe(changes: Partial<Me>): Promise<Me>;
  forget(): Promise<void>;
}

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<SessionState['status']>('loading');
  const [me, setMe] = useState<Me | null>(null);

  const forget = useCallback(async () => {
    setSession(null);
    await storage.remove(TOKEN);
    await storage.remove(ME);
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
      async updateMe(changes) {
        const fresh = await patch<Me>('/me', changes);
        setMe(fresh);
        await storage.set(ME, JSON.stringify(fresh));
        return fresh;
      },
    }),
    [status, me, forget],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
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
