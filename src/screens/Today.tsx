/**
 * Today: the album that arrived for you in each of your groups, what's waiting, new reviews and
 * comments on albums you sent or got, and anything earlier you haven't listened to yet.
 */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { albumDayKey, dayLabel, hourLabel, upcomingDayLabel } from '../../shared/day';
import { recPath } from '../../shared/recPath';
import { aNoun, type Activity, type Delivery, type Person, type TodayGroup, type TodayView } from '../../shared/types';
import { messageOf, post } from '../lib/api';
import { notify } from '../lib/confirm';
import { useMe } from '../lib/session';
import { invalidate, useApi } from '../lib/useApi';
import { useBusy } from '../lib/useBusy';
import { wrapOn } from '../lib/wrapped';
import { AlbumArt } from '../ui/AlbumArt';
import { rememberColors } from '../ui/AlbumTheme';
import { Icon } from '../ui/Icon';
import { Button, Card, Column, Columns, ErrorNote, Row, Screen, Section, T } from '../ui/kit';
import { ClubTile } from '../ui/ClubTile';
import { PlayAll } from '../ui/PlayAll';
import { accountCorner } from '../ui/AccountMenu';
import { Stars } from '../ui/Stars';
import { font, radius, space, useColors, useIsWide } from '../ui/theme';
import { reach, Touch } from '../ui/Touch';
import { Wordmark } from '../ui/Wordmark';
import { WrappedPick } from '../ui/wrap/WrappedPick';
import { PaperFace, paperOf } from '../ui/wrap/paper';
import { JoinWithCode } from './Join';
import { TodaySkeleton } from './Skeletons';
import { MyPickCard, PickCard } from './TodayCards';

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
    setData((v) => v && { ...v, groups: v.groups.map((g) => ({ ...g, today: g.today?.id === d.id ? d : g.today, earlier: g.earlier.map((e) => (e.id === d.id ? d : e)) })) });

  // Clubs with an album today come first.
  const groups = data ? [...data.groups].sort((a, b) => Number(!!b.today) - Number(!!a.today) || Number(!!b.myPick) - Number(!!a.myPick)) : [];
  const many = groups.length > 1;
  // One still wrapped stays out of the colors an album's page starts in: they'd give it away.
  const open = (d: Delivery | null | undefined) => (d && !wrapOn(d) ? d : undefined);
  for (const g of groups) for (const pick of [open(g.today), ...g.earlier.map(open), g.myPick]) if (pick) rememberColors(pick.recId, pick.album.coverColors);
  for (const d of data?.backlog ?? []) if (open(d)) rememberColors(d.recId, d.album.coverColors);

  const streak = data && data.streak > 1 ? <StreakPill count={data.streak} /> : null;
  const main = groups.length === 0 ? (
    <Column>
      <NoGroups />
    </Column>
  ) : (
    groups.map((g) => <GroupToday key={g.group.id} g={g} meId={me.id} many={many} dropHour={data!.dropHour} todayKey={data!.dayKey} onChange={updateDelivery} />)
  );
  // The ones with a card above aren't listed again.
  const carded = new Set(groups.flatMap((g) => g.earlier.map((d) => d.id)));
  const backlog = data?.backlog.filter((d) => !carded.has(d.id)) ?? [];
  const side = data && (data.activity.length > 0 || backlog.length > 0) ? (
    <>
      {data.activity.length > 0 ? <ActivityList items={data.activity} /> : null}
      {backlog.length > 0 ? <Backlog items={backlog} todayKey={data.dayKey} /> : null}
    </>
  ) : undefined;

  return (
    <Screen wide corner={accountCorner} onRefresh={reload} refreshing={loading && !!data}>
      <View style={{ gap: space.md }}>
        {nameInNav ? null : <Wordmark size={26} />}
        <Row wrap style={{ justifyContent: 'space-between' }}>
          <T v="small" soft>
            {longDate(data?.dayKey ?? albumDayKey(new Date(), me.timeZone, me.dropHour))}
          </T>
          {streak}
        </Row>
      </View>
      {error && !data ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && !error ? <TodaySkeleton /> : null}
      {data ? <Columns main={main} side={side} /> : null}
    </Screen>
  );
}

function StreakPill({ count }: { count: number }) {
  const c = useColors();
  return (
    <Row gap={6} style={{ alignSelf: 'flex-start', backgroundColor: c.fill, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill }}>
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

function GroupToday({ g, meId, many, dropHour, todayKey, onChange }: { g: TodayGroup; meId: string; many: boolean; dropHour: number; todayKey: string; onChange: (d: Delivery) => void }) {
  const people = others(g, meId);
  const club = g.group.mode === 'club';
  const heading = club || people.length !== 1 || many ? g.group.name : `From ${people[0].name}`;
  const waitingTotal = g.waiting.reduce((n, w) => n + w.count, 0);
  const next = `The next one comes ${upcomingDayLabel(g.nextDropDay, todayKey)} at ${hourLabel(dropHour)}.`;
  const from = names(g.waiting.map((w) => w.from));
  let empty: string;
  if (g.group.paused) empty = 'Picks start again when an admin resumes it. Anything lined up is waiting.';
  else if (!g.dropToday) empty = `No album today. ${next}`;
  else if (club && waitingTotal === 0 && g.myLinedUp > 0) empty = `You have ${g.myLinedUp === 1 ? 'a pick' : `${g.myLinedUp} picks`} lined up, and nobody else does. ${next}`;
  else if (club) empty = waitingTotal > 0 ? `${from} ${g.waiting.length === 1 ? 'has' : 'have'} picks lined up. ${next}` : `Nobody has a pick lined up. Anyone can add one${g.openToday ? ', and it goes out to the club right away.' : `. ${next}`}`;
  else empty = waitingTotal > 0 ? `${from} ${waitingTotal === 1 ? 'has one' : `${g.waiting.length === 1 ? 'has' : 'have'} ${waitingTotal}`} lined up for you. ${next}` : `When ${names(people)} ${people.length === 1 ? 'lines' : 'line'} one up for you, it arrives here.`;
  // Where everyone gets their own, an unheard one holds back the next (server/src/drops.ts, `heldPick`).
  const holding = !club && !!g.today && !g.today.wrapped && !g.today.mine.listenedAt;
  const more = (g.today || g.myPick) && waitingTotal > 0 ? (
    <View style={{ gap: space.xs }}>
      <T v="small" soft>
        {club ? `${waitingTotal} more ${waitingTotal === 1 ? 'pick' : 'picks'}` : `${waitingTotal} more`} lined up from {from}.
      </T>
      {holding ? (
        <T v="small" soft>
          The next one comes after you listen.
        </T>
      ) : null}
    </View>
  ) : null;
  const earlier = g.earlier.map((d) => <EarlierPick key={d.id} d={d} group={g.group} todayKey={todayKey} onChange={onChange} />);
  const wrap = g.today ? wrapOn(g.today) : null;
  if (g.today && wrap) {
    const d = g.today;
    return (
      <Column>
        <Section big title={heading} leading={many ? <ClubTile name={g.group.name} color={g.group.color} size={28} /> : undefined}>
          {earlier}
          <WrappedPick key={d.id} d={d} wrap={wrap} onOpened={() => onChange({ ...d, wrapped: null })} />
          {g.myPick ? <MyPickCard pick={g.myPick} group={g.group} /> : null}
          {more}
        </Section>
      </Column>
    );
  }
  if (g.today || g.myPick || g.earlier.length) {
    return (
      <Column>
        {earlier}
        {g.today ? <PickCard d={g.today} group={g.group} todayKey={todayKey} /> : null}
        {g.myPick ? <MyPickCard pick={g.myPick} group={g.group} /> : null}
        {more}
      </Column>
    );
  }
  return (
    <Column>
      <Section big title={heading} leading={many ? <ClubTile name={g.group.name} color={g.group.color} size={28} /> : undefined}>
        {people.length === 0 ? (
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
        {more}
      </Section>
    </Column>
  );
}

/** An unheard pick from an earlier day, still in its paper if it was never opened. */
function EarlierPick({ d, group, todayKey, onChange }: { d: Delivery; group: TodayGroup['group']; todayKey: string; onChange: (d: Delivery) => void }) {
  const wrap = wrapOn(d);
  return wrap ? <WrappedPick d={d} wrap={wrap} onOpened={() => onChange({ ...d, wrapped: null })} /> : <PickCard d={d} group={group} todayKey={todayKey} />;
}

function ActivityList({ items }: { items: Activity[] }) {
  const c = useColors();
  const [clearing, clear] = useBusy();
  return (
    <Column>
      <Section
        big
        title="New"
        action={
          <Touch
            onPress={() =>
              void clear(async () => {
                try {
                  await post('/activity/seen');
                  invalidate();
                } catch (e) {
                  notify("Couldn't clear that", messageOf(e));
                }
              })
            }
            aria-busy={clearing}
            hitSlop={reach(36, 20)}
          >
            {clearing ? (
              <ActivityIndicator size="small" color={c.inkSoft} />
            ) : (
              <T v="small" style={{ textDecorationLine: 'underline' }}>
                Clear
              </T>
            )}
          </Touch>
        }
      >
        <View style={{ gap: space.lg }}>
          {items.map((a, i) => (
            <Pressable key={`${a.recId}-${a.at}-${i}`} onPress={() => router.push(recPath(a.recId, a.kind === 'review' ? 'said' : 'talk'))} style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, opacity: pressed ? 0.7 : 1 })}>
              <AlbumArt uri={a.album.artworkUrl} size={56} radius={2} />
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
        </View>
      </Section>
    </Column>
  );
}

/** Earlier albums, as covers side by side from edge to edge. More than two scroll sideways, with the third showing at the edge. */
function Backlog({ items, todayKey }: { items: Delivery[]; todayKey: string }) {
  const wide = useIsWide();
  const window = useWindowDimensions();
  // Beside the album on a desktop window, the column decides; on a phone it's the window's whole width.
  const [column, setColumn] = useState(380);
  const c = useColors();
  const room = wide ? column : window.width;
  const tile = Math.floor(room / (items.length > 2 ? 2.2 : 2));
  return (
    <View onLayout={(e) => setColumn(e.nativeEvent.layout.width)} style={{ gap: space.lg }}>
      <Column>
        <Row style={{ justifyContent: 'space-between' }}>
          <T level={2} v="section" style={{ flexShrink: 1 }}>
            Still to listen
          </T>
          <PlayAll items={items} />
        </Row>
      </Column>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {items.map((d) => (
          <Pressable
            key={d.id}
            onPress={() => router.push(`/rec/${d.recId}`)}
            accessibilityRole="button"
            accessibilityLabel={`${wrapOn(d) ? `Wrapped: ${aNoun(d.album.kind)}` : `${d.album.title} by ${d.album.artist}`}, from ${d.from.name}, ${dayLabel(d.dayKey, todayKey)}`}
            style={({ pressed }) => ({ width: tile, opacity: pressed ? 0.7 : 1 })}
          >
            {wrapOn(d) ? <PaperFace paper={paperOf(d.from, c)} size={tile} radius={0} /> : <AlbumArt uri={d.album.artworkUrl} size={tile} radius={0} />}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
