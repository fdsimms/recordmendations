import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ApiError, get } from '../lib/api';
import { pendingInvite } from '../lib/pendingInvite';
import { Record } from '../ui/AlbumArt';
import { Button, ErrorNote, Screen, T } from '../ui/kit';
import { space } from '../ui/theme';
import { Wordmark } from '../ui/Wordmark';
import { InvitedSkeleton } from './Skeletons';

/**
 * An invite link opened before someone's account is ready, often by a person who has never heard of
 * the app: what it is, which club this is, and the way in. Only the club's name is public; who's in
 * it waits for sign-in. If the name can't be loaded, the page still works without it.
 */
export function InvitedPage({ code, signedIn }: { code: string; signedIn: boolean }) {
  const [club, setClub] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    let current = true;
    get<{ name: string }>(`/invites/${code}/club`)
      .then((r) => {
        if (current) setClub(r.name);
      })
      .catch((e) => {
        if (!current || !(e instanceof ApiError) || e.status !== 404) return;
        setGone(e.message);
        void pendingInvite.clear();
      })
      .finally(() => {
        if (current) setLooked(true);
      });
    return () => {
      current = false;
    };
  }, [code]);

  return (
    <Screen contentStyle={{ gap: space.xxl }}>
      <View style={{ gap: space.xl }}>
        <Record size={88} />
        <Wordmark size={40} />
      </View>
      {looked ? (
        <View style={{ gap: space.lg }}>
          {gone ? (
            <ErrorNote message={gone} />
          ) : (
            <>
              <T level={2} v="title">{club ? `You're invited to ${club}` : "You're invited to a club"}</T>
              <T>One album a day, picked by someone who knows you. You'll line up albums for them too.</T>
              {signedIn ? null : <T soft>Enter your email and we'll send you a code. There's no password to make.</T>}
            </>
          )}
          <Button label={signedIn ? 'Continue' : gone ? 'Sign in' : 'Sign in or sign up'} onPress={() => router.replace(signedIn ? '/welcome' : '/sign-in')} />
        </View>
      ) : (
        <InvitedSkeleton signedIn={signedIn} />
      )}
    </Screen>
  );
}
