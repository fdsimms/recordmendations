/** The shelf's filters and sorting, so the screen only draws what these decide. */
import type { AlbumKind, HistoryItem, Person, ShelfReview } from './types.ts';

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

/** One person's rating on a tile, with what they wrote for the popup. */
export interface TileRater {
  who: Person;
  rating: number;
  review: ShelfReview;
}

/**
 * One line under a tile, each led by a circle for whoever it's about:
 * - `rated`: one person's stars, yours (`mine`) or theirs;
 * - `prompt`: you haven't rated it yet;
 * - `waiting`: someone you sent it to hasn't rated it (`who` null when it went to several);
 * - `hidden`: others have reviewed it, but a club keeps theirs from you until you rate;
 * - `group`: several people's ratings, averaged.
 */
export type TileRow =
  | { kind: 'rated'; mine: boolean; rater: TileRater }
  | { kind: 'prompt'; who: Person }
  | { kind: 'waiting'; who: Person | null }
  | { kind: 'hidden'; count: number }
  | { kind: 'group'; average: number; raters: TileRater[] };

/** What a shelf tile says about ratings: yours first, then the others'. Nothing when the group has ratings off. */
export function tileRows(h: HistoryItem): TileRow[] {
  if (!h.ratingsOn) return [];
  const rows: TileRow[] = [];
  const rater = (r: { who: Person; rating: number | null; review: ShelfReview }): TileRater | null => (r.rating ? { who: r.who, rating: r.rating, review: r.review } : null);
  const mine = h.direction === 'received' ? h.ratings[0] : undefined;
  if (mine) {
    const own = rater(mine);
    rows.push(own ? { kind: 'rated', mine: true, rater: own } : { kind: 'prompt', who: mine.who });
  }
  if (h.hiddenReviews > 0) rows.push({ kind: 'hidden', count: h.hiddenReviews });
  const others = (h.direction === 'received' ? h.otherRatings : h.ratings).flatMap((r) => rater(r) ?? []);
  if (others.length === 1) rows.push({ kind: 'rated', mine: false, rater: others[0] });
  else if (others.length > 1) rows.push({ kind: 'group', average: others.reduce((n, r) => n + r.rating, 0) / others.length, raters: others });
  else if (h.direction === 'sent') rows.push({ kind: 'waiting', who: h.ratings.length === 1 ? h.ratings[0].who : null });
  return rows;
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
