/** A group: its people, the invite link, its name, bringing over old albums, and leaving. */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { CADENCES, hourLabel, WEEKDAY_NAMES, type Cadence } from '../../shared/day';
import { SHARE_KINDS, type Group, type GroupMode, type ShareKind } from '../../shared/types';
import { del, messageOf, patch, post } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { inviteLink } from '../lib/links';
import { shareLink } from '../lib/share';
import { useMe } from '../lib/session';
import { invalidate, useApi } from '../lib/useApi';
import { Avatar, Button, Card, Choice, Divider, ErrorNote, Field, IconButton, Loading, Row, Screen, Section, T, Toggle } from '../ui/kit';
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

      <GroupSettings g={g} maker={maker} makerName={g.members.find((m) => m.id === g.createdBy)?.name ?? 'whoever started it'} />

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

const MODE_HINT: Record<GroupMode, string> = {
  each: 'Each person gets their own pick, from the others in turn. Good for two people.',
  club: "Everyone gets the same pick on the same day, and talks about it in one place. Picks take turns around the group, and nobody sees the others' take until they've given their own.",
};
const SHARES_LABEL: Record<ShareKind, string> = { albums: 'Albums', episodes: 'Podcast episodes', videos: 'Videos and mixes' };
const SHARES_HINT: Record<ShareKind, string> = {
  albums: 'Searched by name, or a link from Spotify, Apple Music, YouTube Music, Bandcamp, Tidal or Deezer.',
  episodes: 'Searched by show, or a link from Apple Podcasts, Spotify, Overcast or Pocket Casts.',
  videos: 'Links to YouTube videos, and mixes on SoundCloud, Mixcloud or NTS.',
};
const CADENCE_LABEL: Record<Cadence, string> = { daily: 'Every day', weekdays: 'Weekdays', weekly: 'Once a week' };
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** How the group's albums go out and how often. Only whoever started the group can change it. */
function GroupSettings({ g, maker, makerName }: { g: Group; maker: boolean; makerName: string }) {
  const me = useMe();
  const save = async (changes: Partial<Pick<Group, 'mode' | 'cadence' | 'weeklyDay' | 'shares' | 'ratings'>>) => {
    try {
      await patch(`/groups/${g.id}/settings`, changes);
      invalidate();
    } catch (e) {
      notify("Couldn't change the group", messageOf(e));
    }
  };
  const often = g.cadence === 'weekly' ? `Once a week, on ${WEEKDAY_NAMES[g.weeklyDay]}s` : CADENCE_LABEL[g.cadence];
  if (!maker) {
    return (
      <Section title="How picks go out">
        <Card>
          <T>
            {g.mode === 'club' ? 'Everyone gets the same' : 'Everyone gets their own'}. {often}. Shares {g.shares.map((k) => SHARES_LABEL[k].toLowerCase()).join(', ')}.
            {g.ratings ? '' : ' No ratings, just notes and comments.'}
          </T>
          <T v="small" soft>
            {MODE_HINT[g.mode]} Only {makerName} can change this.
          </T>
        </Card>
      </Section>
    );
  }
  return (
    <Section title="How picks go out">
      <Card style={{ gap: space.lg }}>
        <View style={{ gap: space.sm }}>
          <Choice<GroupMode>
            options={[
              { value: 'each', label: 'Everyone gets their own' },
              { value: 'club', label: 'Everyone gets the same' },
            ]}
            value={g.mode}
            onChange={(mode) => void save({ mode })}
          />
          <T v="small" soft>
            {MODE_HINT[g.mode]}
          </T>
        </View>
        <Divider />
        <View style={{ gap: space.xs }}>
          <T>What it shares</T>
          {SHARE_KINDS.map((k) => {
            const on = g.shares.includes(k);
            return (
              <Toggle
                key={k}
                label={SHARES_LABEL[k]}
                hint={on && g.shares.length === 1 ? `${SHARES_HINT[k]} A group shares at least one kind.` : SHARES_HINT[k]}
                value={on}
                onChange={(next) => {
                  // The last kind left can't be turned off: a group has to share something.
                  if (!next && g.shares.length === 1) return;
                  void save({ shares: next ? SHARE_KINDS.filter((x) => x === k || g.shares.includes(x)) : g.shares.filter((x) => x !== k) });
                }}
              />
            );
          })}
        </View>
        <Divider />
        <Toggle
          label="Ratings"
          hint={g.ratings ? 'Everyone can rate what they get, 1 to 5 stars.' : 'No stars: people share what they thought in notes and comments. Ratings already given come back if you turn this on.'}
          value={g.ratings}
          onChange={(ratings) => void save({ ratings })}
        />
        <Divider />
        <View style={{ gap: space.sm }}>
          <T>How often</T>
          <Choice<Cadence> options={CADENCES.map((value) => ({ value, label: CADENCE_LABEL[value] }))} value={g.cadence} onChange={(cadence) => void save({ cadence })} />
          {g.cadence === 'weekly' ? (
            <Choice<number> options={SHORT_DAYS.map((label, value) => ({ value, label }))} value={g.weeklyDay} onChange={(weeklyDay) => void save({ weeklyDay })} />
          ) : null}
          <T v="small" soft>
            Albums arrive at each person's own time (yours is {hourLabel(me.dropHour)}, under You).
          </T>
        </View>
      </Card>
    </Section>
  );
}
