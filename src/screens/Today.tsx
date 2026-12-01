/**
 * Today: the album that arrived for you in each of your groups, what's waiting, new reviews and
 * comments on albums you sent or got, and anything earlier you haven't listened to yet.
 */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { dayLabel, hourLabel } from '../../shared/day';
import type { Activity, Delivery, Person, TodayGroup, TodayView } from '../../shared/types';
import { messageOf, patch, post } from '../lib/api';
import { notify } from '../lib/confirm';
import { useMe } from '../lib/session';
import { invalidate, useApi } from '../lib/useApi';
import { AlbumTitle, OpenButtons, SenderNote, albumFacts } from '../ui/Album';
import { AlbumArt } from '../ui/AlbumArt';
import { Icon } from '../ui/Icon';
import { Avatar, Button, Card, ErrorNote, Loading, Row, Screen, Section, T } from '../ui/kit';
import { Stars } from '../ui/Stars';
import { font, radius, space, useColors } from '../ui/theme';
import { Wordmark } from '../ui/Wordmark';
import { JoinWithCode } from './Join';


const longDate = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
};

const others = (g: TodayGroup, meId: string) => g.members.filter((m) => m.id !== meId);
const names = (people: Person[]) => (people.length <= 2 ? people.map((p) => p.name).join(' and ') : `${people.slice(0, -1).map((p) => p.name).join(', ')} and ${people.at(-1)!.name}`);

export function TodayScreen() {
  const me = useMe();
  const { data, error, loading, reload, setData } = useApi<TodayView>('/today');

  const updateDelivery = (d: Delivery) =>
    setData((v) => v && { ...v, groups: v.groups.map((g) => (g.today?.id === d.id ? { ...g, today: d } : g)) });

  return (
    <Screen topInset onRefresh={reload} refreshing={loading && !!data}>
      <View style={{ gap: space.sm }}>
        <Wordmark size={26} />
        {data ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small" soft>
              {longDate(data.dayKey)}
            </T>
            {data.streak > 1 ? <StreakPill days={data.streak} /> : null}
          </Row>
        ) : null}
      </View>
      {error && !data ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && !error ? <Loading /> : null}
      {data && data.groups.length === 0 ? <NoGroups /> : null}
      {data?.groups.map((g) => (
        <GroupToday key={g.group.id} g={g} meId={me.id} many={data.groups.length > 1} dropHour={data.dropHour} onChange={updateDelivery} />
      ))}
      {data && data.activity.length > 0 ? <ActivityList items={data.activity} /> : null}
      {data && data.backlog.length > 0 ? <Backlog items={data.backlog} todayKey={data.dayKey} /> : null}
    </Screen>
  );
}

function StreakPill({ days }: { days: number }) {
  const c = useColors();
  return (
    <Row gap={6} style={{ backgroundColor: c.fill, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill }}>
      <Icon name="disc" size={14} color={c.accent} />
      <T v="small" style={{ fontFamily: font.semi }}>
        {days} days in a row
      </T>
    </Row>
  );
}

function NoGroups() {
  return (
    <Card>
      <T v="title">Start with someone</T>
      <T soft>Recordmendations is for two people or a small group. Each of you lines up albums for the others, and one arrives each day.</T>
      <Button label="Start a group" icon="plus" onPress={() => router.push('/group-new')} />
      <JoinWithCode />
    </Card>
  );
}

function GroupToday({ g, meId, many, dropHour, onChange }: { g: TodayGroup; meId: string; many: boolean; dropHour: number; onChange: (d: Delivery) => void }) {
  const people = others(g, meId);
  const heading = people.length === 0 ? g.group.name : people.length === 1 && !many ? `From ${people[0].name}` : g.group.name;
  const waitingTotal = g.waiting.reduce((n, w) => n + w.count, 0);
  return (
    <Section title={heading}>
      {g.today ? (
        <TodayCard d={g.today} onChange={onChange} />
      ) : people.length === 0 ? (
        <Card>
          <T>Nobody else is in {g.group.name} yet.</T>
          <Button label="Invite someone" icon="share" kind="secondary" onPress={() => router.push(`/group/${g.group.id}`)} />
        </Card>
      ) : (
        <Card>
          <T v="heading">Nothing today yet.</T>
          <T soft>
            {waitingTotal > 0
              ? `${names(g.waiting.map((w) => w.from))} ${waitingTotal === 1 ? 'has one' : `${g.waiting.length === 1 ? 'has' : 'have'} ${waitingTotal}`} lined up for you. The next one arrives at ${hourLabel(dropHour)}.`
              : `When ${names(people)} ${people.length === 1 ? 'lines' : 'line'} one up for you, it arrives here.`}
          </T>
          <Button label={`Send ${people.length === 1 ? people[0].name : 'them'} one`} kind="secondary" icon="send" onPress={() => router.push({ pathname: '/send', params: { groupId: g.group.id } })} />
        </Card>
      )}
      {g.today && waitingTotal > 0 ? (
        <T v="small" soft>
          {waitingTotal} more lined up from {names(g.waiting.map((w) => w.from))}.
        </T>
      ) : null}
    </Section>
  );
}

function TodayCard({ d, onChange }: { d: Delivery; onChange: (d: Delivery) => void }) {
  const me = useMe();
  const c = useColors();
  const [saving, setSaving] = useState(false);
  const rate = async (rating: number | null) => {
    onChange({ ...d, mine: { ...d.mine, rating } });
    setSaving(true);
    try {
      onChange(await patch<Delivery>(`/deliveries/${d.id}`, { rating }));
      invalidate();
    } catch (e) {
      onChange(d);
      notify("Couldn't save your rating", messageOf(e));
    } finally {
      setSaving(false);
    }
  };
  const listened = async () => {
    try {
      onChange(await patch<Delivery>(`/deliveries/${d.id}`, { listened: !d.mine.listenedAt }));
    } catch (e) {
      notify("Couldn't save that", messageOf(e));
    }
  };
  return (
    <Card style={{ padding: space.xl, gap: space.lg }}>
      <Pressable onPress={() => router.push(`/rec/${d.recId}`)} accessibilityRole="button" accessibilityLabel={`${d.album.title} by ${d.album.artist}. Open details.`} style={{ gap: space.lg }}>
        <View style={{ alignItems: 'center' }}>
          <AlbumArt uri={d.album.artworkUrl} size={210} record />
        </View>
        <View style={{ gap: space.sm }}>
          <AlbumTitle album={d.album} big />
          <T v="small" soft>
            {albumFacts(d.album)}
          </T>
        </View>
        <Row gap={space.sm}>
          <Avatar name={d.from.name} size={24} />
          <T v="small" soft>
            Picked by {d.from.name}
            {d.toEveryone ? ' for everyone' : ''}
          </T>
        </Row>
        <SenderNote note={d.note} from={d.from.name} />
      </Pressable>
      <OpenButtons album={d.album} service={me.service} />
      <View style={{ height: 1, backgroundColor: c.border }} />
      <Row style={{ justifyContent: 'space-between' }}>
        <Stars value={d.mine.rating} onChange={(n) => void rate(n)} size={28} />
        {saving ? null : (
          <Pressable onPress={() => void listened()} accessibilityRole="checkbox" accessibilityState={{ checked: !!d.mine.listenedAt }} hitSlop={8}>
            <Row gap={6}>
              <Icon name="check" size={18} color={d.mine.listenedAt ? c.accent : c.inkFaint} strokeWidth={2.6} />
              <T v="small" color={d.mine.listenedAt ? c.accent : c.inkSoft} style={{ fontFamily: font.semi }}>
                {d.mine.listenedAt ? 'Listened' : 'Mark listened'}
              </T>
            </Row>
          </Pressable>
        )}
      </Row>
      <Button
        label={d.mine.note ? 'Edit your note' : d.commentCount ? `Notes and ${d.commentCount} ${d.commentCount === 1 ? 'comment' : 'comments'}` : 'Write a note, pick favorite tracks'}
        kind="secondary"
        icon={d.unreadComments ? 'chat' : 'edit'}
        onPress={() => router.push(`/rec/${d.recId}`)}
      />
    </Card>
  );
}

function ActivityList({ items }: { items: Activity[] }) {
  const c = useColors();
  return (
    <Section
      title="New"
      action={
        <Pressable
          onPress={async () => {
            await post('/activity/seen');
            invalidate();
          }}
          hitSlop={8}
        >
          <T v="small" color={c.accent} style={{ fontFamily: font.semi }}>
            Clear
          </T>
        </Pressable>
      }
    >
      <Card style={{ gap: space.lg }}>
        {items.map((a, i) => (
          <Pressable key={`${a.recId}-${a.at}-${i}`} onPress={() => router.push(`/rec/${a.recId}`)} style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, opacity: pressed ? 0.7 : 1 })}>
            <AlbumArt uri={a.album.artworkUrl} size={48} radius={6} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="small">
                <T v="small" style={{ fontFamily: font.semi }}>
                  {a.who.name}
                </T>{' '}
                {a.kind === 'review' ? 'reviewed' : 'commented on'} {a.album.title}
              </T>
              {a.rating ? <Stars value={a.rating} size={13} /> : null}
              {a.text ? (
                <T v="small" soft numberOfLines={2}>
                  {a.text}
                </T>
              ) : null}
            </View>
          </Pressable>
        ))}
      </Card>
    </Section>
  );
}

function Backlog({ items, todayKey }: { items: Delivery[]; todayKey: string }) {
  return (
    <Section title="Still to listen">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md }}>
        {items.map((d) => (
          <Pressable key={d.id} onPress={() => router.push(`/rec/${d.recId}`)} style={({ pressed }) => ({ width: 112, gap: 6, opacity: pressed ? 0.7 : 1 })}>
            <AlbumArt uri={d.album.artworkUrl} size={112} />
            <T v="small" numberOfLines={1} style={{ fontFamily: font.semi }}>
              {d.album.title}
            </T>
            <T v="small" soft numberOfLines={1}>
              {dayLabel(d.dayKey, todayKey)} · {d.from.name}
            </T>
          </Pressable>
        ))}
      </ScrollView>
    </Section>
  );
}
