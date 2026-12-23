/**
 * Today: the album that arrived for you in each of your groups, what's waiting, new reviews and
 * comments on albums you sent or got, and anything earlier you haven't listened to yet.
 */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { dayLabel, hourLabel, upcomingDayLabel } from '../../shared/day';
import { recPath } from '../../shared/recPath';
import { kindNoun, type Activity, type Delivery, type Person, type TodayGroup, type TodayView } from '../../shared/types';
import { messageOf, patch, post } from '../lib/api';
import { notify } from '../lib/confirm';
import { useMe } from '../lib/session';
import { invalidate, useApi } from '../lib/useApi';
import { AlbumFacts, AlbumTitle, OpenButtons } from '../ui/Album';
import { AlbumArt } from '../ui/AlbumArt';
import { ArtGlow } from '../ui/ArtGlow';
import { ListenedToggle } from '../ui/CheckBox';
import { Icon } from '../ui/Icon';
import { Button, Card, Columns, ErrorNote, Loading, Row, Screen, Section, T } from '../ui/kit';
import { ClubTile } from '../ui/ClubTile';
import { accountCorner } from '../ui/AccountMenu';
import { PickedBy } from '../ui/PickedBy';
import { Stars } from '../ui/Stars';
import { CoverButton, HeroCover, useHeroSize } from '../ui/TodayHero';
import { font, radius, space, useColors } from '../ui/theme';
import { reach, Touch } from '../ui/Touch';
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
  // On the web the name sits in the navigation bar already (WebTabs).
  const nameInNav = Platform.OS === 'web';

  const updateDelivery = (d: Delivery) =>
    setData((v) => v && { ...v, groups: v.groups.map((g) => (g.today?.id === d.id ? { ...g, today: d } : g)) });

  // The first of today's albums lights the top of the page.
  // One album and nothing else to pick from: the page gives it room and a play button.
  const solo = data ? data.groups.filter((g) => g.today || g.myPick).length === 1 : false;
  const glowArt = data?.groups.find((g) => g.today?.album.artworkUrl)?.today?.album.artworkUrl;

  return (
    <Screen wide topInset corner={accountCorner} onRefresh={reload} refreshing={loading && !!data} backdrop={glowArt ? <ArtGlow uri={glowArt} /> : undefined}>
      <View style={{ gap: space.md }}>
        {nameInNav ? null : <Wordmark size={26} />}
        {data ? (
          <Row wrap style={{ justifyContent: 'space-between' }}>
            {/* Ink, since it sits on the glow. */}
            <T v="small">{longDate(data.dayKey)}</T>
            {data.streak > 1 ? <StreakPill count={data.streak} /> : null}
          </Row>
        ) : null}
      </View>
      {error && !data ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && !error ? <Loading /> : null}
      {data ? (
        <Columns
          main={data.groups.length === 0 ? <NoGroups /> : data.groups.map((g) => (
            <GroupToday key={g.group.id} g={g} meId={me.id} many={data.groups.length > 1} solo={solo} dropHour={data.dropHour} todayKey={data.dayKey} onChange={updateDelivery} />
          ))}
          side={
            data.activity.length > 0 || data.backlog.length > 0 ? (
              <>
                {data.activity.length > 0 ? <ActivityList items={data.activity} /> : null}
                {data.backlog.length > 0 ? <Backlog items={data.backlog} todayKey={data.dayKey} /> : null}
              </>
            ) : undefined
          }
        />
      ) : null}
    </Screen>
  );
}

function StreakPill({ count }: { count: number }) {
  const c = useColors();
  return (
    <Row gap={6} style={{ backgroundColor: c.fill, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill }}>
      <Icon name="disc" size={14} color={c.accent} />
      <T v="small" style={{ fontFamily: font.semi }}>
        Listened to {count} in a row
      </T>
    </Row>
  );
}

function NoGroups() {
  return (
    <Card>
      <T level={2} v="title">Start with someone</T>
      <T soft>Recordmendations is for two people or a small club. Each of you lines up albums for the others, and one arrives each day.</T>
      <Button label="Start a club" icon="plus" onPress={() => router.push('/group-new')} />
      <JoinWithCode />
    </Card>
  );
}

function GroupToday({ g, meId, many, solo, dropHour, todayKey, onChange }: { g: TodayGroup; meId: string; many: boolean; solo: boolean; dropHour: number; todayKey: string; onChange: (d: Delivery) => void }) {
  const people = others(g, meId);
  const club = g.group.mode === 'club';
  const heading = club || people.length !== 1 || many ? g.group.name : `From ${people[0].name}`;
  const waitingTotal = g.waiting.reduce((n, w) => n + w.count, 0);
  const next = `The next one comes ${upcomingDayLabel(g.nextDropDay, todayKey)} at ${hourLabel(dropHour)}.`;
  const from = names(g.waiting.map((w) => w.from));
  let empty: string;
  // Their own picks aren't counted in `waiting`, so on a day off just say when the next one comes.
  if (g.group.paused) empty = 'Picks start again when an admin resumes it. Anything lined up is waiting.';
  else if (!g.dropToday) empty = `No album today. ${next}`;
  else if (club) empty = waitingTotal > 0 ? `${from} ${g.waiting.length === 1 ? 'has' : 'have'} picks lined up. ${next}` : `Nobody has a pick lined up. Anyone can add one${g.openToday ? ', and it goes out to the club right away.' : `. ${next}`}`;
  else empty = waitingTotal > 0 ? `${from} ${waitingTotal === 1 ? 'has one' : `${g.waiting.length === 1 ? 'has' : 'have'} ${waitingTotal}`} lined up for you. ${next}` : `When ${names(people)} ${people.length === 1 ? 'lines' : 'line'} one up for you, it arrives here.`;
  return (
    <Section onArt title={heading} leading={many ? <ClubTile name={g.group.name} color={g.group.color} size={24} /> : undefined}>
      {g.myPick ? <MyPickCard pick={g.myPick} groupName={g.group.name} solo={solo} /> : null}
      {g.today ? (
        <TodayCard d={g.today} onChange={onChange} solo={solo} />
      ) : g.myPick ? null : people.length === 0 ? (
        <Card>
          <T>Nobody else is in {g.group.name} yet.</T>
          <Button label="Invite someone" icon="share" kind="secondary" onPress={() => router.push(`/group/${g.group.id}`)} />
        </Card>
      ) : (
        <Card>
          <T v="heading">{g.group.paused ? 'The club is paused.' : g.openToday ? 'Today is open.' : g.dropToday ? 'Nothing today yet.' : 'No album today.'}</T>
          <T soft>{g.dropToday || g.group.paused ? empty : empty.replace(/^No album today\. /, '')}</T>
          <Button
            label={club ? 'Add a pick' : `Send ${people.length === 1 ? people[0].name : 'them'} one`}
            kind="secondary"
            icon="send"
            onPress={() => router.push({ pathname: '/send', params: { groupId: g.group.id } })}
          />
        </Card>
      )}
      {(g.today || g.myPick) && waitingTotal > 0 ? (
        <T v="small" soft>
          {club ? `${waitingTotal} more ${waitingTotal === 1 ? 'pick' : 'picks'}` : `${waitingTotal} more`} lined up from {from}.
        </T>
      ) : null}
    </Section>
  );
}

/** Where everyone gets the same pick, the day it's yours: who has it and who has listened so far. */
function MyPickCard({ pick, groupName, solo }: { pick: NonNullable<TodayGroup['myPick']>; groupName: string; solo: boolean }) {
  const me = useMe();
  const heroSize = useHeroSize();
  const listened = `${pick.listened} of ${pick.members} in ${groupName} ${pick.listened === 1 ? 'has' : 'have'} listened`;
  if (solo) {
    return (
      <Card style={{ padding: space.xl, gap: space.lg, alignItems: 'stretch' }}>
        <T v="label" center>
          Today's {kindNoun(pick.album.kind)} is your pick
        </T>
        <View style={{ alignItems: 'center' }}>
          <HeroCover recId={pick.recId} album={pick.album} me={me} size={heroSize} />
        </View>
        <View style={{ gap: 4 }}>
          <T v="title">{pick.album.title}</T>
          <T soft>{pick.album.artist}</T>
        </View>
        <T v="small" soft>
          {listened}
        </T>
        <Button label="Open details" kind="secondary" onPress={() => router.push(`/rec/${pick.recId}`)} />
      </Card>
    );
  }
  return (
    <Card onPress={() => router.push(`/rec/${pick.recId}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
      <AlbumArt uri={pick.album.artworkUrl} size={72} radius={8} />
      <View style={{ flex: 1, gap: 4 }}>
        <T v="label">Today's {kindNoun(pick.album.kind)} is your pick</T>
        <T v="heading" numberOfLines={1}>
          {pick.album.title}
        </T>
        <T v="small" soft numberOfLines={1}>
          {pick.album.artist}
        </T>
        <T v="small" soft>
          {listened}
        </T>
      </View>
    </Card>
  );
}

function TodayCard({ d, onChange, solo }: { d: Delivery; onChange: (d: Delivery) => void; solo: boolean }) {
  const me = useMe();
  const heroSize = useHeroSize();
  const c = useColors();
  const [saving, setSaving] = useState(false);
  const rate = async (rating: number | null) => {
    onChange({ ...d, mine: { ...d.mine, rating }, unsent: true });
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
  // The stars save to a draft. The group sees the rating once it's submitted.
  const submit = async () => {
    setSaving(true);
    try {
      onChange(await patch<Delivery>(`/deliveries/${d.id}`, { submit: true }));
      invalidate();
    } catch (e) {
      notify("Couldn't submit your rating", messageOf(e));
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
  const open = () => router.push(`/rec/${d.recId}`);
  return (
    <Card style={{ padding: space.xl, gap: space.lg, backgroundColor: c.surfaceOverArt }}>
      {/* The cover opens the album too, but on its own: Play sits on it, and VoiceOver can't reach a button inside another button. */}
      <View style={{ alignItems: 'center' }}>
        {solo ? (
          <HeroCover recId={d.recId} album={d.album} me={me} size={heroSize} onOpen={open} />
        ) : (
          <CoverButton onPress={open}>
            <AlbumArt uri={d.album.artworkUrl} size={d.album.kind === 'video' ? 300 : 210} wide={d.album.kind === 'video'} record={d.album.kind === 'album'} />
          </CoverButton>
        )}
      </View>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${d.album.title} by ${d.album.artist}. Open details.`} style={{ gap: space.lg }}>
        <View style={{ gap: space.md }}>
          <AlbumTitle album={d.album} big />
          <AlbumFacts album={d.album} short />
        </View>
        <PickedBy d={d} />
      </Pressable>
      <OpenButtons album={d.album} me={me} mineOnly />
      <View style={{ height: 1, backgroundColor: c.border }} />
      <Row wrap gap={space.sm} style={{ justifyContent: 'space-between' }}>
        {d.ratings ? <Stars value={d.mine.rating} onChange={(n) => void rate(n)} size={28} /> : <View />}
        {saving ? null : (
          <ListenedToggle small on={!!d.mine.listenedAt} label="Mark listened" onPress={() => void listened()} />
        )}
      </Row>
      {d.unsent && (d.mine.rating !== null || d.mine.note) ? <Button label="Submit your take" onPress={() => void submit()} busy={saving} /> : null}
      <Button
        label={
          d.mine.note
            ? 'Edit your note'
            : d.commentCount
              ? `Notes and ${d.commentCount} ${d.commentCount === 1 ? 'comment' : 'comments'}`
              : d.album.kind === 'album'
                ? 'Add a note and favorites'
                : 'Write a note'
        }
        kind="secondary"
        icon={d.unreadComments ? 'chat' : 'edit'}
        onPress={() => router.push(recPath(d.recId, d.unreadComments ? 'talk' : 'take'))}
      />
    </Card>
  );
}

function ActivityList({ items }: { items: Activity[] }) {
  const c = useColors();
  return (
    <Section
      onArt
      title="New"
      action={
        <Touch
          onPress={async () => {
            try {
              await post('/activity/seen');
              invalidate();
            } catch (e) {
              notify("Couldn't clear that", messageOf(e));
            }
          }}
          hitSlop={reach(36, 20)}
        >
          {/* Ink rather than the accent: a pale cover's glow leaves the accent too faint to read. */}
          <T v="small" style={{ fontFamily: font.semi }}>
            Clear
          </T>
        </Touch>
      }
    >
      <Card style={{ gap: space.lg }}>
        {items.map((a, i) => (
          <Pressable key={`${a.recId}-${a.at}-${i}`} onPress={() => router.push(recPath(a.recId, a.kind === 'review' ? 'said' : 'talk'))} style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, opacity: pressed ? 0.7 : 1 })}>
            <AlbumArt uri={a.album.artworkUrl} size={48} radius={6} />
            <View style={{ flex: 1, gap: 4 }}>
              <T v="small">
                <T v="small" style={{ fontFamily: font.semi }}>
                  {a.who.name}
                </T>{' '}
                {a.kind === 'review' ? 'reviewed' : 'commented on'} {a.album.title}
              </T>
              {a.rating ? <Stars value={a.rating} size={13} color={c.starOther} /> : null}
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
    <Section onArt title="Still to listen">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md }}>
        {items.map((d) => (
          <Pressable key={d.id} onPress={() => router.push(`/rec/${d.recId}`)} style={({ pressed }) => ({ width: 112, gap: 6, opacity: pressed ? 0.7 : 1 })}>
            <AlbumArt uri={d.album.artworkUrl} size={112} />
            <T v="small" numberOfLines={1} style={{ fontFamily: font.semi }}>
              {d.album.title}
            </T>
            <T v="small" soft numberOfLines={1}>
              {d.from.name}
            </T>
            <T v="small" soft numberOfLines={1}>
              {dayLabel(d.dayKey, todayKey)}
            </T>
          </Pressable>
        ))}
      </ScrollView>
    </Section>
  );
}
