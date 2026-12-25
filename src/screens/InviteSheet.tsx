import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import type { Group } from '../../shared/types';
import { NAME_MAX } from '../../shared/types';
import { messageOf } from '../lib/api';
import { inviteSheetHtml } from '../lib/inviteSheet';
import { inviteLink } from '../lib/links';
import { printHtml } from '../lib/printHtml';
import { useMe } from '../lib/session';
import { useApi } from '../lib/useApi';
import { Button, Card, ErrorNote, Field, Screen, T } from '../ui/kit';
import { InviteSheetPreview } from './InviteSheetPreview';
import { InviteSheetSkeleton } from './Skeletons';

const NOTE_MAX = 400;

/** A page to print and give someone, with a QR code of the group's invite link (inviteSheet.ts). */
export function InviteSheetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { data: groups, error, reload } = useApi<Group[]>('/groups');
  const g = groups?.find((x) => x.id === id);
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [signoff, setSignoff] = useState(`From ${me.name}`);
  const [busy, setBusy] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const html = useMemo(
    () => (g ? inviteSheetHtml({ to, note, signoff, groupName: g.name, link: inviteLink(g.inviteCode), code: g.inviteCode }) : ''),
    [g, to, note, signoff],
  );

  if (error && !groups) return <Screen><ErrorNote message={error} onRetry={reload} /></Screen>;
  if (!groups) return <Screen><InviteSheetSkeleton signoff={signoff} /></Screen>;
  if (!g) return <Screen><T>You're not in this club anymore.</T></Screen>;

  const print = async () => {
    setBusy(true);
    setPrintError(null);
    try {
      await printHtml(html);
    } catch (e) {
      // Closing the iPhone's print dialog without printing rejects with this. That's not a failure.
      if (!/did not complete/i.test(messageOf(e))) setPrintError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen keyboard>
      <T soft>
        A page to print and give someone. It has a QR code that opens the invite to {g.name}, with the link and code written out under it.
      </T>
      <Card>
        <Field label="Who it's for" value={to} onChangeText={setTo} placeholder="Their name" maxLength={NAME_MAX} autoCapitalize="words" />
        <Field
          label="A note"
          optional
          value={note}
          onChangeText={setNote}
          placeholder="e.g. Happy birthday."
          multiline
          maxLength={NOTE_MAX}
        />
        <Field label="Signed" value={signoff} onChangeText={setSignoff} maxLength={NAME_MAX + 20} />
      </Card>
      {printError ? <ErrorNote message={`Couldn't print the invite. ${printError}`} /> : null}
      <Button label="Print" icon="print" onPress={() => void print()} busy={busy} />
      <T v="small" soft>
        The printed code works until {g.name} gets a new invite link.
      </T>
      <InviteSheetPreview html={html} />
    </Screen>
  );
}
