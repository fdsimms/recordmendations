/** The shelf's filters and sorting, so the screen only draws what these decide. */
import type { AlbumKind, HistoryItem } from './types.ts';

export type KindFilter = 'all' | AlbumKind;
export type ListenedFilter = 'all' | 'listened' | 'not-listened';
export type RatingFilter = 'all' | 'five' | 'four-up' | 'unrated';
export type ShelfSort = 'newest' | 'oldest' | 'rating' | 'title' | 'artist';

export interface ShelfFilters {
  kind: KindFilter;
  listened: ListenedFilter;
  rating: RatingFilter;
}

export const NO_FILTERS: ShelfFilters = { kind: 'all', listened: 'all', rating: 'all' };

/** What a rec scored: your own rating for one you were sent, the average of what it got for one you sent. */
export function scoreOf(h: HistoryItem): number | null {
  const given = h.ratings.map((r) => r.rating).filter((n): n is number => !!n);
  return given.length ? given.reduce((a, b) => a + b, 0) / given.length : null;
}

/** Whether you listened (received) or anyone it went to did (sent). A rating counts as having listened. */
export function listenedTo(h: HistoryItem): boolean {
  return h.ratings.some((r) => r.listened || !!r.rating);
}

export function matchesFilters(h: HistoryItem, f: ShelfFilters): boolean {
  if (f.kind !== 'all' && h.album.kind !== f.kind) return false;
  if (f.listened !== 'all' && listenedTo(h) !== (f.listened === 'listened')) return false;
  const score = scoreOf(h);
  if (f.rating === 'five') return score !== null && score >= 5;
  if (f.rating === 'four-up') return score !== null && score >= 4;
  if (f.rating === 'unrated') return score === null;
  return true;
}

export function activeFilterCount(f: ShelfFilters): number {
  return (f.kind !== 'all' ? 1 : 0) + (f.listened !== 'all' ? 1 : 0) + (f.rating !== 'all' ? 1 : 0);
}

const text = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

/** `items` arrive newest first. Ties keep that order, and anything unrated goes last when sorting by rating. */
export function sortShelf(items: HistoryItem[], sort: ShelfSort): HistoryItem[] {
  const order = new Map(items.map((h, i) => [h, i]));
  const byDate = (a: HistoryItem, b: HistoryItem) => order.get(a)! - order.get(b)!;
  const out = [...items];
  switch (sort) {
    case 'newest':
      return out;
    case 'oldest':
      return out.reverse();
    case 'rating':
      return out.sort((a, b) => (scoreOf(b) ?? -1) - (scoreOf(a) ?? -1) || byDate(a, b));
    case 'title':
      return out.sort((a, b) => text(a.album.title, b.album.title) || byDate(a, b));
    case 'artist':
      return out.sort((a, b) => text(a.album.artist, b.album.artist) || text(a.album.title, b.album.title) || byDate(a, b));
  }
}
