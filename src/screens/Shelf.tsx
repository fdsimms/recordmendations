/** The shelf: every album you've sent or been sent, newest first, as a wall of covers. */
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import type { AlbumKind, HistoryItem, Person } from '../../shared/types';
import { matchesFilters, NO_FILTERS, type ShelfFilters, type ShelfSort, showShelfTools, sortShelf } from '../../shared/shelf';
import { useMe } from '../lib/session';
import { useApi } from '../lib/useApi';
import { AlbumArt } from '../ui/AlbumArt';
import { ArtWash } from '../ui/ArtWash';
import { Choice, ErrorNote, Loading, Screen, T } from '../ui/kit';
import { accountCorner } from '../ui/AccountMenu';
import { font, space, WIDE, WIDE_FROM } from '../ui/theme';
import { SORT_LABEL, ShelfFilterPanel } from './ShelfFilters';
import { ShelfStats } from './ShelfStats';
import { PickBadge, pickLabel, TileRatings } from './ShelfTileInfo';

type Filter = 'all' | 'received' | 'sent';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (key: string | null) => (key ? `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}` : 'Not sent yet');

export function ShelfScreen() {
  const me = useMe();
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
  const tools = !!data && showShelfTools(data.length, { filter, person, filters, sort });

  return (
    <Screen wide topInset corner={accountCorner} onRefresh={reload} refreshing={loading && !!data}>
      <View style={{ gap: space.md }}>
        <T v="display">Shelf</T>
        {data && tools ? <ShelfStats shared={data.length} average={avg} /> : null}
      </View>
      {error && !data ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && !error ? <Loading /> : null}
      {data && tools ? (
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
              return (
                <Pressable
                  key={`${h.direction}-${h.recId}`}
                  onPress={() => router.push(`/rec/${h.recId}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`${h.album.title} by ${h.album.artist}, ${pickLabel(h)}`}
                  style={({ pressed }) => ({ width: tile, gap: 4, opacity: pressed ? 0.7 : 1 })}
                >
                  <ArtWash uri={h.album.artworkUrl} bleed={WASH_BLEED} />
                  <View>
                    <AlbumArt uri={h.album.artworkUrl} size={tile} radius={8} />
                    <PickBadge h={h} />
                  </View>
                  <T v="small" numberOfLines={2} style={{ fontFamily: font.semi }}>
                    {h.album.title}
                  </T>
                  {h.album.kind !== 'album' ? (
                    <T v="small" soft numberOfLines={1}>
                      {KIND_LABEL[h.album.kind]}
                    </T>
                  ) : null}
                  <T v="small" soft numberOfLines={2}>
                    {h.album.artist}
                  </T>
                  <TileRatings h={h} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </Screen>
  );
}

// How far a tile's color wash reaches past it; under half the gap between tiles, so neighbors never touch.
const WASH_BLEED = space.md / 2 - 1;

const KIND_LABEL: Record<AlbumKind, string> = { album: 'Album', episode: 'Podcast', video: 'Video', mix: 'Mix' };
