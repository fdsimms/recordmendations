import { Redirect } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { pendingInvite } from '../lib/pendingInvite';
import { useSession } from '../lib/session';

/**
 * "/" goes wherever the person belongs: sign-in, the welcome screen, an invite they opened before
 * signing in, or Today. It's the one route open in every state, so it's also where a protected
 * screen falls back to (a protected route as the root's first screen made expo-router redirect
 * forever), and where signing in and finishing the welcome screen land.
 */
export default function Index() {
  const { status, me } = useSession();
  const ready = status === 'signedIn' && !!me && !me.needsSetup;
  const [invite, setInvite] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (ready) void pendingInvite.get().then((code) => setInvite(code ?? null));
  }, [ready]);
  if (status === 'loading') return null;
  if (status !== 'signedIn' || !me) return <Redirect href="/sign-in" />;
  if (me.needsSetup) return <Redirect href="/welcome" />;
  if (invite === undefined) return null;
  return <Redirect href={invite ? `/join/${invite}` : '/today'} />;
}
