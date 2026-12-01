/** A group: its people, the invite link, its name, bringing over old albums, and leaving. */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import type { Group } from '../../shared/types';
import { del, messageOf, patch, post } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { inviteLink } from '../lib/links';
import { shareLink } from '../lib/share';
import { useMe } from '../lib/session';
import { invalidate, useApi } from '../lib/useApi';
import { Avatar, Button, Card, Divider, ErrorNote, Field, IconButton, Loading, Row, Screen, Section, T } from '../ui/kit';
import { space, useColors } from '../ui/theme';

export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const c = useColors();
  const { data: groups, error, reload } = useApi<Group[]>('/groups');
  const g = groups?.find((x) => x.id === id);
  const [name, setName] = useState<string | null>(null);
  const [shared, setShared] = useState<string | null>(null);

  if (error && !groups) return <Screen><ErrorNote message={error} onRetry={reload} /></Screen>;
  if (!groups) return <Screen><Loading /></Screen>;
  if (!g) return <Screen><T>You're not in this group anymore.</T></Screen>;

  const link = inviteLink(g.inviteCode);
  const maker = g.createdBy === me.id;
  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: g.name }} />
      <Section title="Invite">
        <Card>
          <T soft>Send this link to anyone you want in {g.name}. They sign in with their email and they're in.</T>
          <T selectable style={{ fontWeight: '600' }}>
            {link}
          </T>
          <Row wrap>
            <Button
              label="Share the link"
              icon="share"
              small
              onPress={async () => {
                const r = await shareLink(link, `Join me on Recordmendations: we each pick an album a day for the other.`);
                setShared(r === 'copied' ? 'Copied. Paste it into a text or email.' : null);
              }}
            />
            <Button
              label="New link"
              kind="ghost"
              small
              onPress={async () => {
                if (!(await confirm('Make a new link?', "The old link stops working. People already in the group stay.", 'Make a new link'))) return;
                await post(`/groups/${g.id}/invite`);
                invalidate();
              }}
            />
          </Row>
          {shared ? <T v="small" color={c.accent}>{shared}</T> : null}
        </Card>
      </Section>

      <Section title={`${g.members.length} ${g.members.length === 1 ? 'person' : 'people'}`}>
        <Card style={{ gap: space.md }}>
          {g.members.map((m, i) => (
            <View key={m.id} style={{ gap: space.md }}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <Avatar name={m.name} size={32} />
                <T style={{ flex: 1 }}>
                  {m.name}
                  {m.id === me.id ? ' (you)' : ''}
                  {m.id === g.createdBy ? ' · started it' : ''}
                </T>
                {maker && m.id !== me.id ? (
                  <IconButton
                    icon="close"
                    size={18}
                    color={c.inkFaint}
                    label={`Remove ${m.name}`}
                    onPress={async () => {
                      if (!(await confirm(`Remove ${m.name}?`, `They stop getting albums from ${g.name}. What they already got stays on their shelf.`, 'Remove'))) return;
                      try {
                        await del(`/groups/${g.id}/members/${m.id}`);
                        invalidate();
                      } catch (e) {
                        notify("Couldn't remove them", messageOf(e));
                      }
                    }}
                  />
                ) : null}
              </Row>
            </View>
          ))}
        </Card>
      </Section>

      <Section title="Name">
        <Field
          value={name ?? g.name}
          onChangeText={setName}
          maxLength={40}
          returnKeyType="done"
          onBlur={async () => {
            if (name === null || !name.trim() || name.trim() === g.name) return;
            try {
              await patch(`/groups/${g.id}`, { name });
              invalidate();
            } catch (e) {
              notify("Couldn't rename the group", messageOf(e));
            }
          }}
        />
      </Section>

      {g.members.length === 2 ? (
        <Section title="From the old app">
          <Card>
            <T soft>Bring over the albums you two shared in the old Recordmendations, from a CSV exported from Airtable.</T>
            <Button label="Bring over old albums" kind="secondary" small onPress={() => router.push(`/import/${g.id}`)} style={{ alignSelf: 'flex-start' }} />
          </Card>
        </Section>
      ) : null}

      <Button
        label={`Leave ${g.name}`}
        kind="danger"
        onPress={async () => {
          const alone = g.members.length === 1;
          if (!(await confirm(`Leave ${g.name}?`, alone ? "You're the only one in it, so the group and its albums are deleted." : "You stop getting albums from it, and your queue there won't go out. What you already got stays.", 'Leave'))) return;
          try {
            await del(`/groups/${g.id}/members/${me.id}`);
            invalidate();
            router.back();
          } catch (e) {
            notify("Couldn't leave the group", messageOf(e));
          }
        }}
      />
    </Screen>
  );
}

export function NewGroupScreen() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const g = await post<Group>('/groups', { name });
      invalidate();
      router.replace(`/group/${g.id}`);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <Screen keyboard>
      <T soft>A group is the people who send each other albums: the two of you, or a few friends. You'll get a link to invite them next.</T>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Us, or Book Club" autoFocus maxLength={40} returnKeyType="done" onSubmitEditing={() => name.trim() && void create()} error={error} />
      <Button label="Start the group" onPress={() => void create()} busy={busy} disabled={!name.trim()} />
    </Screen>
  );
}
