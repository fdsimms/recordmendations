import React, { useState } from 'react';
import { View } from 'react-native';
import { hourLabel } from '../../shared/day';
import { SERVICE_NAMES, SERVICES, type Service } from '../../shared/links';
import { messageOf } from '../lib/api';
import { pushCopy, pushSupported, registerForPush } from '../lib/push';
import { useMe, useSession } from '../lib/session';
import { Button, Choice, ErrorNote, Field, Screen, T, Toggle } from '../ui/kit';
import { space } from '../ui/theme';
import { Wordmark } from '../ui/Wordmark';

export const DROP_HOURS = [5, 6, 7, 8, 9, 10, 12, 17];

/** The first screen after signing up: a name, where they listen, and when their album arrives. */
export function WelcomeScreen() {
  const me = useMe();
  const { updateMe } = useSession();
  const [name, setName] = useState('');
  const [service, setService] = useState<Service>(me.service);
  const [dropHour, setDropHour] = useState(me.dropHour);
  const [notify, setNotify] = useState(true);
  const [emailDrops, setEmailDrops] = useState(!pushSupported);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const done = async () => {
    setBusy(true);
    setError(null);
    try {
      if (pushSupported && notify) await registerForPush(true);
      // Once saved, the welcome screen closes and "/" takes them on (to an invite they opened first, if any).
      await updateMe({ name: name.trim(), service, dropHour, emailDrops, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Screen topInset keyboard contentStyle={{ paddingTop: 56, gap: space.xxl }}>
      <View style={{ gap: space.md }}>
        <Wordmark size={30} />
        <T v="title">Welcome! A few things first.</T>
      </View>
      <Field label="What do your friends call you?" value={name} onChangeText={setName} placeholder="e.g. Frankie" autoFocus autoComplete="given-name" textContentType="givenName" maxLength={40} />
      <View style={{ gap: space.md }}>
        <T v="label">Where do you listen?</T>
        <Choice options={SERVICES.map((s) => ({ value: s, label: SERVICE_NAMES[s] }))} value={service} onChange={setService} />
        <T v="small" soft>
          Albums open here, whichever app the person who picked them uses. When the exact album can't be found here, it opens a search for it.
        </T>
      </View>
      <View style={{ gap: space.md }}>
        <T v="label">When should your album arrive?</T>
        <Choice options={DROP_HOURS.map((h) => ({ value: h, label: hourLabel(h) }))} value={dropHour} onChange={setDropHour} />
        <T v="small" soft>
          Each morning (or whenever you pick), the next album someone lined up for you shows up.
        </T>
      </View>
      {pushSupported ? (
        <Toggle label="Notify me when it arrives" hint="Plus when someone reviews an album you sent." value={notify} onChange={setNotify} />
      ) : (
        <View style={{ gap: space.md }}>
          <Toggle label="Email me when one arrives" hint={pushCopy.emailHint} value={emailDrops} onChange={setEmailDrops} />
          {pushCopy.installHint ? (
            <T v="small" soft>
              {pushCopy.installHint}
            </T>
          ) : null}
        </View>
      )}
      {error ? <ErrorNote message={error} /> : null}
      <Button label="Let's go" onPress={() => void done()} busy={busy} disabled={!name.trim()} />
    </Screen>
  );
}
