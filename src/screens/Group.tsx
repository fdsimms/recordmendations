/**
 * A group: its people and who its admins are, the invite link, how it works, its name, and leaving.
 * Admins (`Group.admins`) can do everything; everyone else can share the link and leave. The server
 * decides (actions.ts requireAdmin); this only hides what someone can't do.
 */
import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { CADENCES, hourLabel, WEEKDAY_NAMES, type Cadence } from '../../shared/day';
import { SHARE_KINDS, type Group, type ShareKind } from '../../shared/types';
import { del, messageOf, patch, post, put } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { inviteLink } from '../lib/links';
import { shareLink } from '../lib/share';
import { inviteMessage } from '../lib/inviteText';
import { MODE_HINT, MODE_TITLE, ModeOptions } from './ModeOptions';
import { useMe } from '../lib/session';
import { invalidate, useApi } from '../lib/useApi';
import { GroupProfile } from './GroupProfile';
import { GroupReports } from './GroupReports';
import { ReportButton } from '../ui/Moderation';
import { Avatar, Button, Card, Choice, Divider, ErrorNote, Field, IconButton, Loading, Row, Screen, Section, T, Toggle } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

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
  const admin = g.admins.includes(me.id);
  const adminNames = names(g.members.filter((m) => g.admins.includes(m.id)).map((m) => (m.id === me.id ? 'you' : m.name)));
  const setAdmin = async (memberId: string, value: boolean) => {
    try {
      await put(`/groups/${g.id}/admins/${memberId}`, { admin: value });
      invalidate();
    } catch (e) {
      notify("Couldn't change who's an admin", messageOf(e));
    }
  };
  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: g.name }} />
      <GroupProfile groupId={g.id} memberCount={g.members.length} />
      {admin ? (
      <Section title="Group name">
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
      ) : null}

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
                const r = await shareLink(link, inviteMessage(g.name));
                setShared(r === 'copied' ? 'Copied. Paste it into a text or email.' : null);
              }}
            />
            <Button
              label="Copy link"
              icon="copy"
              kind="secondary"
              small
              onPress={async () => {
                await Clipboard.setStringAsync(link);
                setShared('Copied. Paste it into a text or email.');
              }}
            />
            <Button label="Print an invite" icon="print" kind="secondary" small onPress={() => router.push(`/invite-sheet/${g.id}`)} />
            {admin ? (
              <Button
                label="New link"
                icon="link"
                kind="secondary"
                small
                onPress={async () => {
                  if (!(await confirm('Make a new link?', "The old link and any printed invites stop working. People already in the group stay.", 'Make a new link'))) return;
                  await post(`/groups/${g.id}/invite`);
                  invalidate();
                }}
              />
            ) : null}
          </Row>
          {shared ? <T v="small" color={c.accent}>{shared}</T> : null}
        </Card>
      </Section>

      <Section title={`${g.members.length} ${g.members.length === 1 ? 'person' : 'people'}`}>
        <Card style={{ gap: space.lg }}>
          {g.members.map((m, i) => {
            const isAdmin = g.admins.includes(m.id);
            const onlyAdmin = isAdmin && g.admins.length === 1;
            return (
            <View key={m.id} style={{ gap: space.md }}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <Pressable onPress={() => router.push(`/person/${m.id}`)} accessibilityRole="button" accessibilityLabel={`${m.name}'s profile`}>
                  <Avatar name={m.name} size={32} />
                </Pressable>
                <Row gap={space.sm} style={{ flex: 1 }}>
                  <Pressable onPress={() => router.push(`/person/${m.id}`)} accessibilityRole="button" style={{ flexShrink: 1 }}>
                    <T style={{ flexShrink: 1 }} numberOfLines={1}>
                      {m.name}
                      {m.id === me.id ? ' (you)' : ''}
                    </T>
                  </Pressable>
                  {isAdmin ? (
                    <View style={{ backgroundColor: c.fill, borderRadius: radius.pill, paddingVertical: 2, paddingHorizontal: space.sm }}>
                      <T v="label" color={c.accent} style={{ letterSpacing: 0.8 }}>
                        Admin
                      </T>
                    </View>
                  ) : null}
                </Row>
                {m.id !== me.id ? <ReportButton target={{ kind: 'person', id: m.id }} who={m} size={18} /> : null}
                {admin && m.id !== me.id ? (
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
              {admin && !onlyAdmin ? (
                <Row style={{ paddingLeft: 32 + space.md }}>
                  <Button
                    small
                    kind="ghost"
                    style={{ paddingHorizontal: 0, paddingVertical: 2 }}
                    label={isAdmin ? (m.id === me.id ? 'Stop being an admin' : 'Remove as admin') : 'Make admin'}
                    onPress={async () => {
                      if (!isAdmin && !(await confirm(`Make ${m.name} an admin?`, `They'll be able to change how ${g.name} works, rename it, make new invite links, remove people and choose admins.`, 'Make admin'))) return;
                      await setAdmin(m.id, !isAdmin);
                    }}
                  />
                </Row>
              ) : null}
            </View>
            );
          })}
        </Card>
        {admin && g.admins.length === 1 ? null : (
          <T v="small" soft>
            {admin ? `The admins are ${adminNames}.` : `${adminNames.charAt(0).toUpperCase()}${adminNames.slice(1)} ${g.admins.length === 1 ? 'is the admin' : 'are the admins'}: they can change how the group works, rename it and invite with a new link.`}
          </T>
        )}
      </Section>

      {admin ? <GroupReports groupId={g.id} /> : null}

      <GroupSettings g={g} admin={admin} adminNames={adminNames} />

      <Button
        label={`Leave ${g.name}`}
        kind="danger"
        onPress={async () => {
          const alone = g.members.length === 1;
          // The server makes whoever joined next an admin when the last one leaves (keepAnAdmin).
          const next = admin && g.admins.length === 1 ? g.members.find((m) => m.id !== me.id) : undefined;
          const message = alone
            ? "You're the only one in it, so the group and its albums are deleted."
            : `You stop getting picks from it, and your queue there won't go out. What you already got stays.${next ? ` ${next.name} becomes the admin.` : ''}`;
          if (!(await confirm(`Leave ${g.name}?`, message, 'Leave'))) return;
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
      <Field label="Group name" value={name} onChangeText={setName} placeholder="e.g. Us, or Record Club" autoFocus maxLength={40} returnKeyType="done" onSubmitEditing={() => name.trim() && void create()} error={error} />
      <Button label="Start the group" onPress={() => void create()} busy={busy} disabled={!name.trim()} />
    </Screen>
  );
}

const SHARES_LABEL: Record<ShareKind, string> = { albums: 'Albums', episodes: 'Podcast episodes', videos: 'Videos and mixes' };
const SHARES_HINT: Record<ShareKind, string> = {
  albums: 'Searched by name, or a link from Spotify, Apple Music, YouTube Music, Bandcamp, Tidal or Deezer.',
  episodes: 'Searched by show, or a link from Apple Podcasts, Spotify, Overcast or Pocket Casts.',
  videos: 'Links to YouTube videos, and mixes on SoundCloud, Mixcloud or NTS.',
};
const CADENCE_LABEL: Record<Cadence, string> = { daily: 'Every day', weekdays: 'Weekdays', weekly: 'Once a week' };
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** How the group's picks go out and how often. Only its admins can change it. */
function GroupSettings({ g, admin, adminNames }: { g: Group; admin: boolean; adminNames: string }) {
  const me = useMe();
  const save = async (changes: Partial<Pick<Group, 'mode' | 'cadence' | 'weeklyDay' | 'shares' | 'ratings' | 'paused'>>) => {
    try {
      await patch(`/groups/${g.id}/settings`, changes);
      invalidate();
    } catch (e) {
      notify("Couldn't change the group", messageOf(e));
    }
  };
  const often = g.cadence === 'weekly' ? `Once a week, on ${WEEKDAY_NAMES[g.weeklyDay]}s` : CADENCE_LABEL[g.cadence];
  if (!admin) {
    return (
      <Section title="How picks go out">
        <Card>
          <T>
            {MODE_TITLE[g.mode]}. {often}. Shares {g.shares.map((k) => SHARES_LABEL[k].toLowerCase()).join(', ')}.
            {g.ratings ? '' : ' No ratings, just notes and comments.'}
          </T>
          {g.paused ? <T soft>Paused. No picks go out until an admin resumes the group.</T> : null}
          <T v="small" soft>
            {MODE_HINT[g.mode]} Only {adminNames} can change this.
          </T>
        </Card>
      </Section>
    );
  }
  return (
    <Section title="How picks go out">
      <Card style={{ gap: space.lg }}>
        <ModeOptions value={g.mode} onChange={(mode) => void save({ mode })} />
        <Divider />
        {g.mode === 'club' ? (
          <>
            <Toggle
              label="Pause the group"
              hint={g.paused ? 'Paused. No picks go out and nobody loses their turn. Everything lined up waits here.' : 'Stops picks from going out. Everything lined up waits, and picks start again when you turn this off.'}
              value={g.paused}
              onChange={(paused) => void save({ paused })}
            />
            <Divider />
          </>
        ) : null}
        <View style={{ gap: space.sm }}>
          <T v="label">Shareables</T>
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
        <View style={{ gap: space.md }}>
          <T>How often</T>
          <Choice<Cadence> options={CADENCES.map((value) => ({ value, label: CADENCE_LABEL[value] }))} value={g.cadence} onChange={(cadence) => void save({ cadence })} />
          {g.cadence === 'weekly' ? (
            <Choice<number> options={SHORT_DAYS.map((label, value) => ({ value, label }))} value={g.weeklyDay} onChange={(weeklyDay) => void save({ weeklyDay })} />
          ) : null}
          <T v="small" soft>
            Everyone gets their album at the time they chose. You get yours at {hourLabel(me.dropHour)}. You can change that in Settings.
          </T>
        </View>
      </Card>
    </Section>
  );
}

/** "Ana", "Ana and Ben", "Ana, Ben and Cy". */
function names(list: string[]): string {
  return list.length <= 2 ? list.join(' and ') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
}
