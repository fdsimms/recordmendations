/** The shelf: every album you've sent or been sent, newest first, as a wall of covers. */
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import type { AlbumKind, HistoryItem, Person } from '../../shared/types';
import { matchesFilters, NO_FILTERS, type ShelfFilters, type ShelfSort, sortShelf } from '../../shared/shelf';
import { useMe } from '../lib/session';
import { useApi } from '../lib/useApi';
import { AlbumArt } from '../ui/AlbumArt';
import { Choice, ErrorNote, Loading, Screen, T } from '../ui/kit';
import { Stars } from '../ui/Stars';
import { font, space, useColors, WIDE, WIDE_FROM } from '../ui/theme';
import { SORT_LABEL, ShelfFilterPanel } from './ShelfFilters';

type Filter = 'all' | 'received' | 'sent';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (key: string | null) => (key ? `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}` : 'Not sent yet');

export function ShelfScreen() {
  const me = useMe();
  const c = useColors();
  const { data, error, loading, reload } = useApi<HistoryItem[]>('/history');
  const [filter, setFilter] = useState<Filter>('all');
  const [person, setPerson] = useState<string | null>(null);
  const [filters, setFilters] = useState<ShelfFilters>(NO_FILTERS);
  const [sort, setSort] = useState<ShelfSort>('newest');
  const { width } = useWindowDimensions();
  const cols = width >= WIDE_FROM ? 6 : width > 500 ? 4 : 3;
  const inner = Math.min(width, WIDE) - (space.xl - 4) * 2;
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

  const kinds = useMemo(() => (['album', 'episode', 'video', 'mix'] as AlbumKind[]).filter((k) => (data ?? []).some((h) => h.album.kind === k)), [data]);
  const shown = sortShelf((data ?? []).filter(
    (h) =>
      (filter === 'all' || h.direction === filter) &&
      matchesFilters(h, filters) &&
      (!person || (h.direction === 'received' ? h.from.id === person : h.ratings.some((r) => r.who.id === person))),
  ), sort);
  // Only a date order is grouped by month; any other order is one run under its own name.
  const byDate = sort === 'newest' || sort === 'oldest';
  const months: [string, HistoryItem[]][] = [];
  for (const h of shown) {
    const m = byDate ? monthOf(h.dayKey) : `Sorted by ${SORT_LABEL[sort].toLowerCase()}`;
    if (months.at(-1)?.[0] !== m) months.push([m, []]);
    months.at(-1)![1].push(h);
  }
  const rated = shown.filter((h) => h.direction === 'sent').flatMap((h) => h.ratings.map((r) => r.rating).filter((n): n is number => !!n));
  const avg = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
  const first = data?.length ? data[data.length - 1].dayKey : null;

  return (
    <Screen wide topInset onRefresh={reload} refreshing={loading && !!data}>
      <View style={{ gap: space.md }}>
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
        <View style={{ gap: space.lg }}>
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
          <ShelfFilterPanel kinds={kinds} filters={filters} onFilters={setFilters} sort={sort} onSort={setSort} />
        </View>
      ) : null}
      {data && data.length === 0 ? (
        <T soft>Albums you send and get will line up here, with what everyone thought of them.</T>
      ) : null}
      {data && data.length > 0 && shown.length === 0 ? <T soft>Nothing here with those filters.</T> : null}
      {months.map(([month, items]) => (
        <View key={month} style={{ gap: space.lg }}>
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
                    {h.album.kind === 'album' ? h.album.artist : `${KIND_LABEL[h.album.kind]} · ${h.album.artist}`}
                  </T>
                  <T v="small" numberOfLines={1} color={h.direction === 'sent' ? c.accent : c.ink}>
                    {sub}
                  </T>
                  {h.direction === 'received' ? (
                    rating ? (
                      <>
                        <T v="small" soft numberOfLines={1}>
                          You rated it
                        </T>
                        <Stars value={rating} size={12} />
                      </>
                    ) : null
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

const KIND_LABEL: Record<AlbumKind, string> = { album: 'Album', episode: 'Episode', video: 'Video', mix: 'Mix' };

/** "12 albums", "1 episode", "12 albums, 3 episodes and 1 video". */
function sharedCount(items: HistoryItem[]) {
  const counts = (['album', 'episode', 'video', 'mix'] as AlbumKind[])
    .map((k) => [k, items.filter((h) => h.album.kind === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${n === 1 ? k : k === 'mix' ? 'mixes' : `${k}s`}`);
  if (counts.length === 0) return '0 albums';
  return counts.length === 1 ? counts[0] : `${counts.slice(0, -1).join(', ')} and ${counts.at(-1)}`;
}

function SentRatings({ h }: { h: HistoryItem }) {
  const rated = h.ratings.filter((r) => r.rating);
  if (rated.length === 0) return null;
  if (rated.length === 1) {
    return (
      <>
        <T v="small" soft numberOfLines={1}>
          {rated[0].who.name} rated it
        </T>
        <Stars value={rated[0].rating} size={12} />
      </>
    );
  }
  const avg = rated.reduce((n, r) => n + (r.rating ?? 0), 0) / rated.length;
  return (
    <>
      <T v="small" soft numberOfLines={1}>
        Average of {rated.length}
      </T>
      <T v="small" soft numberOfLines={1}>
        ★ {avg.toFixed(1)}
      </T>
    </>
  );
}
