import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { Me } from '../../shared/types';
import { messageOf, post } from '../lib/api';
import { pendingInvite } from '../lib/pendingInvite';
import { useSession } from '../lib/session';
import { Record } from '../ui/AlbumArt';
import { Button, ErrorNote, Field, Loading, Screen, T } from '../ui/kit';
import { space } from '../ui/theme';
import { Wordmark } from '../ui/Wordmark';
import { AboutLinks } from './AboutLinks';

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Sign in or sign up: an email, then the 6-digit code from it. */
export function SignInScreen() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Came here from an invite link: that's what lets a new email sign up (mayRequestCode).
  const [invited, setInvited] = useState(false);
  useEffect(() => {
    void pendingInvite.get().then((c) => setInvited(!!c));
  }, []);

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    try {
      // An invite link opened before signing in is what lets a new email sign up while sign-ups are
      // invite-only (mayRequestCode on the server).
      await post('/auth/code', { email, invite: await pendingInvite.get() });
      setSentTo(email.trim().toLowerCase());
      setCode('');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value = code) => {
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ session: string; me: Me }>('/auth/verify', { email: sentTo, code: value, timeZone: timeZone() });
      await signIn(r.session, r.me);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    // Screen's `keyboard` already insets its scroll view for the keyboard; wrapping it in a
    // KeyboardAvoidingView as well moved the content up twice.
    <Screen topInset keyboard contentStyle={{ paddingTop: 72, gap: space.xxl }}>
      <View style={{ gap: space.xl }}>
        <Record size={88} />
        <Wordmark size={40} />
        <T v="heading" soft>
          One album a day, picked by someone who knows you.
        </T>
      </View>
      {sentTo ? (
        <View style={{ gap: space.lg }}>
          <T>
            We emailed a code to <T style={{ fontWeight: '700' }}>{sentTo}</T>. Type it here, or tap the button in the email.
          </T>
          <Field
            label="Code"
            value={code}
            onChangeText={(t) => {
              const digits = t.replace(/\D/g, '').slice(0, 6);
              setCode(digits);
              if (digits.length === 6) void verify(digits);
            }}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            placeholder="123456"
            autoFocus
            style={{ fontSize: 24, letterSpacing: 8 }}
          />
          {error ? <ErrorNote message={error} /> : null}
          <Button label="Sign in" onPress={() => void verify()} busy={busy} disabled={code.length !== 6} />
          <Button label="Use a different email" kind="ghost" onPress={() => setSentTo(null)} />
        </View>
      ) : (
        <View style={{ gap: space.lg }}>
          <Field
            label="Your email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            placeholder="you@example.com"
            returnKeyType="send"
            onSubmitEditing={() => void sendCode()}
          />
          {error ? <ErrorNote message={error} /> : null}
          <Button label="Email me a code" onPress={() => void sendCode()} busy={busy} disabled={!email.includes('@')} />
          <T v="small" soft>
            {invited
              ? "New here? Enter your email and we'll make your account."
              : 'Recordmendations is invite-only for now. New here? Ask someone in a club for their invite link, open it, and then sign up.'}
          </T>
          <T v="small" soft>
            By signing in, you agree to the Terms of use below.
          </T>
        </View>
      )}
      <AboutLinks />
    </Screen>
  );
}

/** The link in the sign-in email (/signin?token=...), opened on the web or in the app. */
export function SignInLinkScreen() {
  const { token, invite } = useLocalSearchParams<{ token?: string; invite?: string }>();
  const { signIn, status } = useSession();
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    if (status === 'signedIn' || !token) {
      router.replace('/');
      return;
    }
    // This may not be the browser they opened the invite in (Gmail has its own), so the link carries it. Kept
    // before signing in: if the link has expired, a new code for a new email needs it too.
    Promise.resolve(invite ? pendingInvite.set(invite) : undefined)
      .then(() => post<{ session: string; me: Me }>('/auth/verify', { token, timeZone: timeZone() }))
      .then(async (r) => {
        await signIn(r.session, r.me);
        router.replace('/');
      })
      .catch((e) => setError(messageOf(e)));
  }, [token, invite, signIn, status]);
  return (
    <Screen topInset contentStyle={{ paddingTop: 72 }}>
      <Wordmark size={32} />
      {error ? (
        <>
          <ErrorNote message={error} />
          <Button label="Sign in with a code" onPress={() => router.replace('/sign-in')} />
        </>
      ) : (
        <Loading />
      )}
    </Screen>
  );
}
