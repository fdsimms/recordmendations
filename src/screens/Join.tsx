import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ApiError, get, messageOf, post } from '../lib/api';
import { pendingInvite } from '../lib/pendingInvite';
import { useSession } from '../lib/session';
import { invalidate } from '../lib/useApi';
import { Avatar, Button, Card, ErrorNote, Field, Loading, Row, Screen, T } from '../ui/kit';
import { space } from '../ui/theme';

interface Preview {
  groupId: string;
  name: string;
  members: string[];
}

/**
 * An invite code or link typed in by hand: Today with no group yet, and You behind JoinWithCodeButton.
 * A tapped invite link opens /join/CODE itself (in the iPhone app too, through the associated domain
 * in app.json), so this is for a printed invite's code or a link opened somewhere else.
 */
export function JoinWithCode({ autoFocus }: { autoFocus?: boolean }) {
  const [code, setCode] = useState('');
  return (
    <View style={{ gap: space.lg }}>
      <Field label="Have an invite?" value={code} onChangeText={setCode} placeholder="Paste the link or type the code" autoCapitalize="characters" autoCorrect={false} autoFocus={autoFocus} />
      <Button
        label="Look it up"
        kind="secondary"
        disabled={code.trim().length < 6}
        onPress={() => {
          const c = /join\/([A-Za-z0-9]+)/.exec(code)?.[1] ?? code.replace(/[^A-Za-z0-9]/g, '');
          router.push(`/join/${c.toUpperCase()}`);
        }}
      />
    </View>
  );
}

/** A small "Join with a code" button that opens JoinWithCode in place (the Groups card in Settings). */
export function JoinWithCodeButton() {
  const [open, setOpen] = useState(false);
  if (open) return <JoinWithCode autoFocus />;
  return <Button label="Join with a code" kind="ghost" icon="link" onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />;
}

/** An invite link (/join/CODE): who's in the group, and a button to join. Signed out, it's kept for after sign-in. */
export function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { status, me } = useSession();
  const ready = status === 'signedIn' && !!me && !me.needsSetup;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [gone, setGone] = useState(false);
  const look = () => {
    setError(null);
    get<Preview>(`/invites/${code}`)
      .then(setPreview)
      .catch((e) => {
        setError(messageOf(e));
        // A dead invite is forgotten, or opening the app would come back here every time.
        if (e instanceof ApiError && e.status === 404) {
          setGone(true);
          void pendingInvite.clear();
        }
      });
  };
  const skip = async () => {
    await pendingInvite.clear();
    router.replace('/today');
  };

  useEffect(() => {
    if (status === 'loading') return;
    if (!ready) {
      void pendingInvite.set(code);
      return;
    }
    look();
  }, [code, ready, status]);

  if (!ready) {
    return (
      <Screen>
        <T v="title">You're invited</T>
        <T soft>Sign in first, and the invite will be waiting for you.</T>
        <Button label={status === 'signedIn' ? 'Continue' : 'Sign in'} onPress={() => router.replace(status === 'signedIn' ? '/welcome' : '/sign-in')} />
      </Screen>
    );
  }

  const join = async () => {
    setBusy(true);
    try {
      const r = await post<{ groupId: string }>(`/invites/${code}/join`);
      await pendingInvite.clear();
      invalidate();
      router.replace('/today');
      void r;
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      {error ? <ErrorNote message={error} /> : null}
      {error && !preview ? (
        <Row wrap>
          {gone ? null : <Button label="Try again" kind="secondary" onPress={look} />}
          <Button label="Go to Today" kind={gone ? 'secondary' : 'ghost'} onPress={() => void skip()} />
        </Row>
      ) : null}
      {!preview && !error ? <Loading /> : null}
      {preview ? (
        <Card style={{ gap: space.lg }}>
          <T v="title">Join {preview.name}?</T>
          <View style={{ gap: space.md }}>
            {preview.members.map((m, i) => (
              <Row key={`${m}-${i}`} gap={space.sm}>
                <Avatar name={m} size={28} />
                <T>{m}</T>
              </Row>
            ))}
          </View>
          <T soft>You'll each line up albums for the others, and one arrives for you each day.</T>
          <Button label={`Join ${preview.name}`} onPress={() => void join()} busy={busy} />
          <Button
            label="Not now"
            kind="ghost"
            onPress={() => void skip()}
          />
        </Card>
      ) : null}
    </Screen>
  );
}
