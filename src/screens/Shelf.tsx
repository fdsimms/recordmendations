/** The shelf: every album you've sent or been sent, newest first, as a wall of covers. */
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import type { AlbumKind, HistoryItem, Person } from '../../shared/types';
import { albumDayKey } from '../../shared/day';
import { isNew, matchesFilters, NO_FILTERS, type ShelfFilters, type ShelfSort, showShelfTools, sortShelf } from '../../shared/shelf';
import { useMe } from '../lib/session';
import { useApi } from '../lib/useApi';
import { AlbumArt } from '../ui/AlbumArt';
import { Button, Card, ErrorNote, Screen, T } from '../ui/kit';
import { accountCorner } from '../ui/AccountMenu';
import { size, space, WIDE, WIDE_FROM } from '../ui/theme';
import { FilterButton, filtersInUse, SORT_LABEL, ShelfFilterPanel } from './ShelfFilters';
import { ShelfStats } from './ShelfStats';
import { type ShelfTab, ShelfTabs } from './ShelfTabs';
import { ShelfSkeleton } from './Skeletons';
import { NewSticker, pickLabel, SentBy, TileRatings } from './ShelfTileInfo';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "December", with the year once it isn't this one. */
const monthOf = (key: string | null, thisYear: string) => (key ? `${MONTHS[Number(key.slice(5, 7)) - 1]}${key.slice(0, 4) === thisYear ? '' : ` ${key.slice(0, 4)}`}` : 'Not sent yet');

export function ShelfScreen() {
  const me = useMe();
  const { data, error, loading, reload } = useApi<HistoryItem[]>('/history');
  const [filter, setFilter] = useState<ShelfTab>('all');
  const [filtering, setFiltering] = useState(false);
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
      matchesFilters(h, filters),
  ), sort);
  // Only a date order is grouped by month; any other order is one run under its own name.
  const thisYear = albumDayKey(new Date(), me.timeZone, me.dropHour).slice(0, 4);
  const byDate = sort === 'newest' || sort === 'oldest';
  const months: [string, HistoryItem[]][] = [];
  for (const h of shown) {
    const m = byDate ? monthOf(h.dayKey, thisYear) : `Sorted by ${SORT_LABEL[sort].toLowerCase()}`;
    if (months.at(-1)?.[0] !== m) months.push([m, []]);
    months.at(-1)![1].push(h);
  }
  const rated = shown.filter((h) => h.direction === 'sent').flatMap((h) => h.ratings.map((r) => r.rating).filter((n): n is number => !!n));
  const avg = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
  const tools = !!data && showShelfTools(data.length, { filter, filters, sort });

  return (
    <Screen wide topInset corner={accountCorner} onRefresh={reload} refreshing={loading && !!data}>
      <View style={{ gap: space.md }}>
        <T v="poster">Shelf</T>
        {data && tools ? <ShelfStats shared={data.length} average={avg} /> : null}
      </View>
      {error && !data ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && !error ? <ShelfSkeleton tile={tile} cols={cols} /> : null}
      {data && tools ? (
        <View style={{ gap: space.lg }}>
          <ShelfTabs value={filter} onChange={setFilter} action={<FilterButton count={filtersInUse(filters, sort)} open={filtering} onPress={() => setFiltering(!filtering)} />} />
          {filtering ? <ShelfFilterPanel kinds={kinds} people={people} filters={filters} onFilters={setFilters} sort={sort} onSort={setSort} /> : null}
        </View>
      ) : null}
      {data && data.length === 0 ? (
        <Card>
          <T v="heading">Nothing here yet</T>
          <T soft>Albums you send and get will line up here, with what everyone thought of them.</T>
          <Button label="Send an album" onPress={() => router.navigate('/send')} />
        </Card>
      ) : null}
      {data && data.length > 0 && shown.length === 0 ? <T soft>Nothing here with those filters.</T> : null}
      {months.map(([month, items]) => (
        <View key={month} style={{ gap: space.lg }}>
          <T level={2} v="section">{month}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.xl - 4 }}>
            {items.map((h) => {
              return (
                // The album and its ratings are separate buttons, one above the other: VoiceOver can't reach a button inside another.
                <View key={`${h.direction}-${h.recId}`} style={{ width: tile }}>
                  <Pressable
                    onPress={() => router.push(`/rec/${h.recId}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`${h.album.title} by ${h.album.artist}, ${pickLabel(h)}${isNew(h) ? ', new' : ''}`}
                    style={({ pressed }) => ({ gap: 2, opacity: pressed ? 0.7 : 1 })}
                  >
                    <View style={{ marginBottom: space.xs + 2 }}>
                      <AlbumArt uri={h.album.artworkUrl} size={tile} radius={2} />
                      {isNew(h) ? <NewSticker /> : null}
                    </View>
                    <T v="track" numberOfLines={2} style={{ fontSize: size.body, lineHeight: size.body * 1.2 }}>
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
                    <SentBy h={h} />
                  </Pressable>
                  <TileRatings h={h} />
                </View>
              );
            })}
          </View>
        </View>
      ))}
    </Screen>
  );
}

const KIND_LABEL: Record<AlbumKind, string> = { album: 'Album', episode: 'Podcast', video: 'Video', mix: 'Mix' };
