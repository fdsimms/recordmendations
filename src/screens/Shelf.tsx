/** The shelf: every album you've sent or been sent, newest first, as a wall of covers. */
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import type { HistoryItem, Person } from '../../shared/types';
import { useMe } from '../lib/session';
import { useApi } from '../lib/useApi';
import { AlbumArt } from '../ui/AlbumArt';
import { Choice, ErrorNote, Loading, Screen, T } from '../ui/kit';
import { Stars } from '../ui/Stars';
import { font, READABLE, space, useColors } from '../ui/theme';

type Filter = 'all' | 'received' | 'sent';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (key: string | null) => (key ? `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}` : 'Not sent yet');

export function ShelfScreen() {
  const me = useMe();
  const c = useColors();
  const { data, error, loading, reload } = useApi<HistoryItem[]>('/history');
  const [filter, setFilter] = useState<Filter>('all');
  const [person, setPerson] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const cols = width > 500 ? 4 : 3;
  const inner = Math.min(width, READABLE) - (space.xl - 4) * 2;
  const tile = (inner - space.md * (cols - 1)) / cols;

  const people = useMemo(() => {
    const map = new Map<string, Person>();
    for (const h of data ?? []) {
      if (h.direction === 'received') map.set(h.from.id, h.from);
      else for (const r of h.ratings) map.set(r.who.id, r.who);
    }
    map.delete(me.id);
    return [...map.values()];
  }, [data, me.id]);

  const shown = (data ?? []).filter(
    (h) =>
      (filter === 'all' || h.direction === filter) &&
      (!person || (h.direction === 'received' ? h.from.id === person : h.ratings.some((r) => r.who.id === person))),
  );
  const months: [string, HistoryItem[]][] = [];
  for (const h of shown) {
    const m = monthOf(h.dayKey);
    if (months.at(-1)?.[0] !== m) months.push([m, []]);
    months.at(-1)![1].push(h);
  }
  const rated = shown.filter((h) => h.direction === 'sent').flatMap((h) => h.ratings.map((r) => r.rating).filter((n): n is number => !!n));
  const avg = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
  const first = data?.length ? data[data.length - 1].dayKey : null;

  return (
    <Screen topInset onRefresh={reload} refreshing={loading && !!data}>
      <View style={{ gap: space.sm }}>
        <T v="display">Shelf</T>
        {data && data.length > 0 ? (
          <T soft>
            {sharedCount(data)} shared{first ? ` since ${monthOf(first)}` : ''}.
            {avg ? ` What you sent averages ${avg.toFixed(1)} stars.` : ''}
          </T>
        ) : null}
      </View>
      {error && !data ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && !error ? <Loading /> : null}
      {data && data.length > 0 ? (
        <View style={{ gap: space.md }}>
          <Choice<Filter>
            options={[
              { value: 'all', label: 'All' },
              { value: 'received', label: 'For you' },
              { value: 'sent', label: 'From you' },
            ]}
            value={filter}
            onChange={setFilter}
          />
          {people.length > 1 ? (
            <Choice<string | null> options={[{ value: null, label: 'Everyone' }, ...people.map((p) => ({ value: p.id as string | null, label: p.name }))]} value={person} onChange={setPerson} />
          ) : null}
        </View>
      ) : null}
      {data && data.length === 0 ? (
        <T soft>Albums you send and get will line up here, with what everyone thought of them.</T>
      ) : null}
      {data && data.length > 0 && shown.length === 0 ? <T soft>Nothing here with those filters.</T> : null}
      {months.map(([month, items]) => (
        <View key={month} style={{ gap: space.md }}>
          <T v="label">{month}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            {items.map((h) => {
              const rating = h.direction === 'received' ? h.ratings[0]?.rating : null;
              const sub = h.direction === 'received' ? `From ${h.from.name}` : `To ${h.to?.name ?? 'everyone'}`;
              return (
                <Pressable
                  key={`${h.direction}-${h.recId}`}
                  onPress={() => router.push(`/rec/${h.recId}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`${h.album.title} by ${h.album.artist}, ${sub}`}
                  style={({ pressed }) => ({ width: tile, gap: 4, opacity: pressed ? 0.7 : 1 })}
                >
                  <AlbumArt uri={h.album.artworkUrl} size={tile} radius={8} />
                  <T v="small" numberOfLines={1} style={{ fontFamily: font.semi }}>
                    {h.album.title}
                  </T>
                  <T v="small" soft numberOfLines={1}>
                    {h.album.kind === 'episode' ? `Episode · ${h.album.artist}` : h.album.artist}
                  </T>
                  <T v="small" numberOfLines={1} color={h.direction === 'sent' ? c.accent : c.inkSoft}>
                    {sub}
                  </T>
                  {h.direction === 'received' ? (
                    rating ? <Stars value={rating} size={12} /> : null
                  ) : (
                    <SentRatings h={h} />
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </Screen>
  );
}

/** "12 albums", "1 episode", or "12 albums and 3 episodes". */
function sharedCount(items: HistoryItem[]) {
  const episodes = items.filter((h) => h.album.kind === 'episode').length;
  const albums = items.length - episodes;
  const n = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
  if (!episodes) return n(albums, 'album');
  if (!albums) return n(episodes, 'episode');
  return `${n(albums, 'album')} and ${n(episodes, 'episode')}`;
}

function SentRatings({ h }: { h: HistoryItem }) {
  const rated = h.ratings.filter((r) => r.rating);
  if (rated.length === 0) return null;
  if (rated.length === 1) return <Stars value={rated[0].rating} size={12} />;
  const avg = rated.reduce((n, r) => n + (r.rating ?? 0), 0) / rated.length;
  return (
    <T v="small" soft>
      ★ {avg.toFixed(1)} from {rated.length}
    </T>
  );
}
