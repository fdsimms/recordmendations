/** The shelf's extra filters and its sort order, folded away behind one button (`FilterButton`) so the cover wall stays the main thing. */
import React from 'react';
import type { AlbumKind, Person } from '../../shared/types';
import { activeFilterCount, type KindFilter, type ListenedFilter, NO_FILTERS, type RatingFilter, type ShelfFilters, type ShelfSort } from '../../shared/shelf';
import { Icon } from '../ui/Icon';
import { Button, Card, Choice, T, tap } from '../ui/kit';
import { PickerRow } from '../ui/PickerRow';
import { font, radius, space, useColors } from '../ui/theme';
import { reach, Touch } from '../ui/Touch';

export const SORT_LABEL: Record<ShelfSort, string> = { newest: 'Newest', oldest: 'Oldest', rating: 'Highest rated', title: 'Title', artist: 'Artist' };
const KIND_LABEL: Record<AlbumKind, string> = { album: 'Albums', episode: 'Podcasts', video: 'Videos', mix: 'Mixes' };

export const filtersInUse = (filters: ShelfFilters, sort: ShelfSort) => activeFilterCount(filters) + (sort !== 'newest' ? 1 : 0);

/** Opens the panel, and says how many filters are narrowing the shelf while it's closed. */
export function FilterButton({ count, open, onPress }: { count: number; open: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Touch
      hitSlop={reach(38)}
      accessibilityRole="button"
      accessibilityLabel={count ? `Filter and sort, ${count} on` : 'Filter and sort'}
      aria-expanded={open}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.xs, height: 38, minWidth: 38, justifyContent: 'center', paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: open || count ? c.fill : 'transparent', opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name="filter" size={22} color={c.ink} />
      {count ? (
        <T v="small" style={{ fontFamily: font.semi }}>{count}</T>
      ) : null}
    </Touch>
  );
}

export function ShelfFilterPanel({
  kinds,
  people,
  filters,
  onFilters,
  sort,
  onSort,
}: {
  /** The kinds on the shelf, so a type with nothing on it isn't offered. */
  kinds: AlbumKind[];
  /** Everyone else on the shelf. A list, not pills, so it holds as many people as you're connected to. */
  people: Person[];
  filters: ShelfFilters;
  onFilters: (f: ShelfFilters) => void;
  sort: ShelfSort;
  onSort: (s: ShelfSort) => void;
}) {
  const count = filtersInUse(filters, sort);
  return (
    <Card style={{ gap: space.lg }}>
      {people.length > 1 ? (
        <PickerRow<string>
          label="Person"
          options={[{ value: '', label: 'Everyone' }, ...people.map((p) => ({ value: p.id, label: p.name }))]}
          value={filters.person ?? ''}
          onChange={(person) => onFilters({ ...filters, person: person || null })}
        />
      ) : null}
      {kinds.length > 1 ? (
        <Group label="Type">
          <Choice<KindFilter>
            options={[{ value: 'all', label: 'All' }, ...kinds.map((k) => ({ value: k as KindFilter, label: KIND_LABEL[k] }))]}
            value={filters.kind}
            onChange={(kind) => onFilters({ ...filters, kind })}
          />
        </Group>
      ) : null}
      <Group label="Listened">
        <Choice<ListenedFilter>
          options={[
            { value: 'all', label: 'Any' },
            { value: 'listened', label: 'Listened' },
            { value: 'not-listened', label: 'Not listened yet' },
          ]}
          value={filters.listened}
          onChange={(listened) => onFilters({ ...filters, listened })}
        />
      </Group>
      <Group label="Rating">
        <Choice<RatingFilter>
          options={[
            { value: 'all', label: 'Any' },
            { value: 'five', label: '5 stars' },
            { value: 'four-up', label: '4 stars or more' },
            { value: 'unrated', label: 'Not rated' },
          ]}
          value={filters.rating}
          onChange={(rating) => onFilters({ ...filters, rating })}
        />
      </Group>
      <Group label="Sort by">
        <Choice<ShelfSort> options={(Object.keys(SORT_LABEL) as ShelfSort[]).map((value) => ({ value, label: SORT_LABEL[value] }))} value={sort} onChange={onSort} />
      </Group>
      {count ? (
        <Button
          small
          kind="ghost"
          label="Reset filter and sort"
          onPress={() => {
            onFilters(NO_FILTERS);
            onSort('newest');
          }}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : null}
    </Card>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <T level={2} v="label">{label}</T>
      {children}
    </>
  );
}
