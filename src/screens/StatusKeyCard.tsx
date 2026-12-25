/** Settings: the key another app (dundundun) reads what's due with, made here and shown once. */
import React, { useState } from 'react';
import { View } from 'react-native';
import { API_URL, del, messageOf, post } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { useMe } from '../lib/session';
import { CopyButton } from '../ui/CopyButton';
import { Button, Card, T } from '../ui/kit';
import { space } from '../ui/theme';

export function StatusKeyCard() {
  const me = useMe();
  const [has, setHas] = useState(me.statusKey);
  // The key itself, only until this screen is left: the server keeps its hash and can't show it again.
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState<'make' | 'off' | null>(null);

  const make = async () => {
    if (has && !(await confirm('Make a new key?', 'The old key stops working. Enter the new one in dundundun.', 'Make new key'))) return;
    setBusy('make');
    try {
      const { key } = await post<{ key: string }>('/me/status-key');
      setShown(key);
      setHas(true);
    } catch (e) {
      notify("Couldn't make a key", messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const turnOff = async () => {
    if (!(await confirm('Turn off dundundun?', 'The key stops working, so dundundun no longer shows your albums.', 'Turn off'))) return;
    setBusy('off');
    try {
      await del('/me/status-key');
      setHas(false);
      setShown(null);
    } catch (e) {
      notify("Couldn't turn it off", messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={{ gap: space.lg }}>
      <T soft>dundundun can show today's album, and when a pick is yours, as tasks. Make a key here and enter it in dundundun. The key can't send albums or change anything.</T>
      {shown ? (
        <View style={{ gap: space.md }}>
          <T v="small" soft>
            Server address
          </T>
          <T selectable>{API_URL}</T>
          <T v="small" soft>
            Key (shown once)
          </T>
          <T selectable>{shown}</T>
          <CopyButton label="Copy key" text={shown} kind="secondary" style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : null}
      <Button label={has ? 'Make a new key' : 'Make a key'} kind="secondary" busy={busy === 'make'} disabled={busy === 'off'} onPress={() => void make()} style={{ alignSelf: 'flex-start' }} />
      {has ? <Button label="Turn off" kind="ghost" busy={busy === 'off'} disabled={busy === 'make'} onPress={() => void turnOff()} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} /> : null}
    </Card>
  );
}
