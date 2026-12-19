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
  /** One person's id: what they sent you, or what you sent them. `null` is everyone. */
  person: string | null;
}

export const NO_FILTERS: ShelfFilters = { kind: 'all', listened: 'all', rating: 'all', person: null };

/** What a rec scored: your own rating for one you were sent, the average of what it got for one you sent. */
export function scoreOf(h: HistoryItem): number | null {
  const given = h.ratings.map((r) => r.rating).filter((n): n is number => !!n);
  return given.length ? given.reduce((a, b) => a + b, 0) / given.length : null;
}

/** Your own rating of a rec you were sent. A rec you sent has none: you don't rate your own pick. */
export function yourRating(h: HistoryItem): number | null {
  return h.direction === 'received' ? (h.ratings[0]?.rating ?? null) : null;
}

export type OthersRating = { kind: 'one'; name: string; rating: number } | { kind: 'average'; average: number; count: number };

/** What the other people gave it: one person by name, or several as an average and how many gave one. */
export function othersRating(h: HistoryItem): OthersRating | null {
  const given = (h.direction === 'received' ? h.otherRatings : h.ratings).flatMap((r) => (r.rating ? [{ name: r.who.name, rating: r.rating }] : []));
  if (given.length === 0) return null;
  if (given.length === 1) return { kind: 'one', ...given[0] };
  return { kind: 'average', average: given.reduce((n, r) => n + r.rating, 0) / given.length, count: given.length };
}

/** Whether you listened (received) or anyone it went to did (sent). A rating counts as having listened. */
export function listenedTo(h: HistoryItem): boolean {
  return h.ratings.some((r) => r.listened || !!r.rating);
}

export function matchesFilters(h: HistoryItem, f: ShelfFilters): boolean {
  if (f.kind !== 'all' && h.album.kind !== f.kind) return false;
  if (f.person && !(h.direction === 'received' ? h.from.id === f.person : h.ratings.some((r) => r.who.id === f.person))) return false;
  if (f.listened !== 'all' && listenedTo(h) !== (f.listened === 'listened')) return false;
  const score = scoreOf(h);
  if (f.rating === 'five') return score !== null && score >= 5;
  if (f.rating === 'four-up') return score !== null && score >= 4;
  if (f.rating === 'unrated') return score === null;
  return true;
}

export function activeFilterCount(f: ShelfFilters): number {
  return (f.kind !== 'all' ? 1 : 0) + (f.listened !== 'all' ? 1 : 0) + (f.rating !== 'all' ? 1 : 0) + (f.person ? 1 : 0);
}

/** How many things the shelf holds before its stats, filters and sort are shown: below it, the covers say it all. */
export const SHELF_TOOLS_FROM = 6;

/**
 * Whether the shelf shows its stats, filters and sort. Once anything is filtered or sorted they stay,
 * so a shelf that shrinks never hides what's narrowing it.
 */
export function showShelfTools(count: number, state: { filter: string; filters: ShelfFilters; sort: ShelfSort }): boolean {
  return count >= SHELF_TOOLS_FROM || state.filter !== 'all' || activeFilterCount(state.filters) > 0 || state.sort !== 'newest';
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
