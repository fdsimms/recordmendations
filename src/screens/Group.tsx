/**
 * A group: its people and who its admins are, the invite link, how it works, its name, and leaving.
 * Admins (`Group.admins`) can do everything; everyone else can share the link and leave. The server
 * decides (actions.ts requireAdmin); this only hides what someone can't do.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { CADENCES, hourLabel, WEEKDAY_NAMES, type Cadence } from '../../shared/day';
import { SHARE_KINDS, type Group, type ShareKind } from '../../shared/types';
import { del, messageOf, patch, post } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { inviteLink } from '../lib/links';
import { shareLink } from '../lib/share';
import { inviteMessage } from '../lib/inviteText';
import { MODE_HINT, MODE_TITLE, ModeOptions } from './ModeOptions';
import { useMe } from '../lib/session';
import { useBusy } from '../lib/useBusy';
import { invalidate, useApi } from '../lib/useApi';
import { ClubMembers } from './ClubMembers';
import { type ChangeGroup, GroupColor } from './GroupColor';
import { GroupProfile } from './GroupProfile';
import { GroupReports } from './GroupReports';
import { GroupSkeleton } from './Skeletons';
import { CopyButton } from '../ui/CopyButton';
import { Button, Card, Choice, Divider, ErrorNote, Field, Row, Screen, Section, T, Toggle } from '../ui/kit';
import { space } from '../ui/theme';

export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { data: groups, error, reload, setData } = useApi<Group[]>('/groups');
  const g = groups?.find((x) => x.id === id);
  const [name, setName] = useState<string | null>(null);
  const saving = useRef(0);
  const [linking, runLink] = useBusy();
  const [leaving, runLeave] = useBusy();

  if (error && !groups) return <Screen><ErrorNote message={error} onRetry={reload} /></Screen>;
  if (!groups) return <Screen><GroupSkeleton /></Screen>;
  if (!g) return <Screen><T>You're not in this club anymore.</T></Screen>;

  /** Shows a change to this club at once, and puts it back if it can't be saved. */
  const change: ChangeGroup = async (changes, send, problem) => {
    const was = Object.fromEntries((Object.keys(changes) as (keyof Group)[]).map((k) => [k, g[k]]));
    const put = (to: Partial<Group>) => setData((all) => all?.map((x) => (x.id === g.id ? { ...x, ...to } : x)));
    put(changes);
    saving.current++;
    try {
      await send();
    } catch (e) {
      put(was);
      notify(problem, messageOf(e));
    } finally {
      // Checked with the server once the last one is saved: before then its answer would undo the others here.
      if (--saving.current === 0) invalidate();
    }
  };

  const link = inviteLink(g.inviteCode);
  const admin = g.admins.includes(me.id);
  const adminNames = names(g.members.filter((m) => g.admins.includes(m.id)).map((m) => (m.id === me.id ? 'you' : m.name)));
  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: g.name }} />
      <GroupProfile groupId={g.id} memberCount={g.members.length} />
      {admin ? (
      <Section title="Club name">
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
              notify("Couldn't rename the club", messageOf(e));
            }
          }}
        />
      </Section>
      ) : null}

      {admin ? <GroupColor g={g} change={change} /> : null}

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
              onPress={() => void shareLink(link, inviteMessage(g.name))}
            />
            <CopyButton label="Copy link" text={link} kind="secondary" small />
            <Button label="Print an invite" icon="print" kind="secondary" small onPress={() => router.push(`/invite-sheet/${g.id}`)} />
            {admin ? (
              <Button
                label="New link"
                icon="link"
                kind="secondary"
                small
                busy={linking}
                onPress={async () => {
                  if (!(await confirm('Make a new link?', "The old link and any printed invites stop working. People already in the club stay.", 'Make a new link'))) return;
                  await runLink(async () => {
                    try {
                      await post(`/groups/${g.id}/invite`);
                      // Until it's here, the link above is the old one, which no longer works.
                      await reload();
                      invalidate();
                    } catch (e) {
                      notify("Couldn't make a new link", messageOf(e));
                    }
                  });
                }}
              />
            ) : null}
          </Row>
        </Card>
      </Section>

      <ClubMembers g={g} admin={admin} adminNames={adminNames} />

      {admin ? <GroupReports groupId={g.id} /> : null}

      <GroupSettings g={g} admin={admin} adminNames={adminNames} change={change} />

      <Button
        label={`Leave ${g.name}`}
        kind="danger"
        busy={leaving}
        onPress={async () => {
          const alone = g.members.length === 1;
          // The server makes whoever joined next an admin when the last one leaves (keepAnAdmin).
          const next = admin && g.admins.length === 1 ? g.members.find((m) => m.id !== me.id) : undefined;
          const message = alone
            ? "You're the only one in it, so the club and its albums are deleted."
            : `You stop getting picks from it, and your queue there won't go out. What you already got stays.${next ? ` ${next.name} becomes the admin.` : ''}`;
          if (!(await confirm(`Leave ${g.name}?`, message, 'Leave'))) return;
          await runLeave(async () => {
            try {
              await del(`/groups/${g.id}/members/${me.id}`);
              invalidate();
              router.back();
            } catch (e) {
              notify("Couldn't leave the club", messageOf(e));
            }
          });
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
      <T soft>A club is the people who send each other albums: the two of you, or a few friends. You'll get a link to invite them next.</T>
      <Field label="Club name" value={name} onChangeText={setName} placeholder="e.g. Us, or Record Club" autoFocus maxLength={40} returnKeyType="done" onSubmitEditing={() => name.trim() && void create()} error={error} />
      <Button label="Start the club" onPress={() => void create()} busy={busy} disabled={!name.trim()} />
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
function GroupSettings({ g, admin, adminNames, change }: { g: Group; admin: boolean; adminNames: string; change: ChangeGroup }) {
  const me = useMe();
  const save = (changes: Partial<Pick<Group, 'mode' | 'cadence' | 'weeklyDay' | 'shares' | 'ratings' | 'paused'>>) => change(changes, () => patch(`/groups/${g.id}/settings`, changes), "Couldn't change the club");
  const often = g.cadence === 'weekly' ? `Once a week, on ${WEEKDAY_NAMES[g.weeklyDay]}s` : CADENCE_LABEL[g.cadence];
  if (!admin) {
    return (
      <Section title="How picks go out">
        <Card>
          <T>
            {MODE_TITLE[g.mode]}. {often}. Shares {g.shares.map((k) => SHARES_LABEL[k].toLowerCase()).join(', ')}.
            {g.ratings ? '' : ' No ratings, just notes and comments.'}
          </T>
          {g.paused ? <T soft>Paused. No picks go out until an admin resumes the club.</T> : null}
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
        {g.mode === 'club' && g.members.length > 2 ? (
          <T v="small" soft>
            A pick that someone lined up for one person won't go out unless they send it to everyone.
          </T>
        ) : null}
        <Divider />
        {g.mode === 'club' ? (
          <>
            <Toggle
              label="Pause the club"
              hint={g.paused ? 'Paused. No picks go out and nobody loses their turn. Everything lined up waits here.' : 'Stops picks from going out. Everything lined up waits, and picks start again when you turn this off.'}
              value={g.paused}
              onChange={(paused) => void save({ paused })}
            />
            <Divider />
          </>
        ) : null}
        <View style={{ gap: space.sm }}>
          <T level={3} v="label">Shareables</T>
          {SHARE_KINDS.map((k) => {
            const on = g.shares.includes(k);
            return (
              <Toggle
                key={k}
                label={SHARES_LABEL[k]}
                hint={on && g.shares.length === 1 ? `${SHARES_HINT[k]} A club shares at least one kind.` : SHARES_HINT[k]}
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
