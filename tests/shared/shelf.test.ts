import { describe, expect, it } from 'vitest';
import { activeFilterCount, listenedTo, matchesFilters, NO_FILTERS, othersRating, scoreOf, SHELF_TOOLS_FROM, showShelfTools, sortShelf, yourRating } from '../../shared/shelf.ts';
import type { AlbumKind, HistoryItem } from '../../shared/types.ts';

const who = { id: 'u', name: 'Josh' } as HistoryItem['from'];
function item(id: string, title: string, o: { kind?: AlbumKind; artist?: string; ratings?: [number | null, boolean][] } = {}): HistoryItem {
  return {
    recId: id, direction: 'received', dayKey: '2026-12-01', groupId: 'g', groupName: 'G',
    album: { id, kind: o.kind ?? 'album', title, artist: o.artist ?? 'Artist', artworkUrl: null, year: null },
    from: who, to: null, commentCount: 0, otherRatings: [],
    ratings: (o.ratings ?? []).map(([rating, listened]) => ({ who, rating, listened })),
  };
}

describe('scoreOf and listenedTo', () => {
  it('averages the ratings and treats a rating as listened', () => {
    expect(scoreOf(item('a', 'A', { ratings: [[5, true], [3, true], [null, false]] }))).toBe(4);
    expect(scoreOf(item('a', 'A', { ratings: [[null, true]] }))).toBeNull();
    expect(listenedTo(item('a', 'A', { ratings: [[4, false]] }))).toBe(true);
    expect(listenedTo(item('a', 'A', { ratings: [[null, false]] }))).toBe(false);
    expect(listenedTo(item('a', 'A'))).toBe(false);
  });
});

describe('matchesFilters', () => {
  const five = item('1', 'Five', { ratings: [[5, true]] });
  const four = item('2', 'Four', { kind: 'episode', ratings: [[4, true]] });
  const heard = item('3', 'Heard', { ratings: [[null, true]] });
  const unheard = item('4', 'Unheard', { kind: 'video', ratings: [[null, false]] });
  const all = [five, four, heard, unheard];
  const ids = (f: Partial<typeof NO_FILTERS>) => all.filter((h) => matchesFilters(h, { ...NO_FILTERS, ...f })).map((h) => h.recId);

  it('filters by type, listened and rating, alone or together', () => {
    expect(ids({})).toEqual(['1', '2', '3', '4']);
    expect(ids({ kind: 'episode' })).toEqual(['2']);
    expect(ids({ listened: 'listened' })).toEqual(['1', '2', '3']);
    expect(ids({ listened: 'not-listened' })).toEqual(['4']);
    expect(ids({ rating: 'five' })).toEqual(['1']);
    expect(ids({ rating: 'four-up' })).toEqual(['1', '2']);
    expect(ids({ rating: 'unrated' })).toEqual(['3', '4']);
    expect(ids({ listened: 'listened', rating: 'unrated' })).toEqual(['3']);
  });

  it('counts the filters in use', () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
    expect(activeFilterCount({ kind: 'mix', listened: 'listened', rating: 'all', person: null })).toBe(2);
    expect(activeFilterCount({ ...NO_FILTERS, person: 'u' })).toBe(1);
  });
});

describe('sortShelf', () => {
  const a = item('a', 'beta', { artist: 'Zed', ratings: [[3, true]] });
  const b = item('b', 'Alpha', { artist: 'Yan', ratings: [[5, true]] });
  const c = item('c', 'Gamma', { artist: 'Yan' });
  const d = item('d', 'alpha', { artist: 'Yan', ratings: [[3, true]] });
  const list = [a, b, c, d];
  const ids = (s: Parameters<typeof sortShelf>[1]) => sortShelf(list, s).map((h) => h.recId);

  it('keeps newest first, reverses for oldest, and does not change its input', () => {
    expect(ids('newest')).toEqual(['a', 'b', 'c', 'd']);
    expect(ids('oldest')).toEqual(['d', 'c', 'b', 'a']);
    expect(list.map((h) => h.recId)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('sorts by rating with unrated last, ties newest first', () => {
    expect(ids('rating')).toEqual(['b', 'a', 'd', 'c']);
  });
  it('sorts titles and artists without regard to case', () => {
    expect(ids('title')).toEqual(['b', 'd', 'a', 'c']);
    expect(ids('artist')).toEqual(['b', 'd', 'c', 'a']);
  });
});

describe('yourRating and othersRating', () => {
  const ben = { id: 'b', name: 'Ben' } as HistoryItem['from'];
  const cy = { id: 'c', name: 'Cy' } as HistoryItem['from'];
  const sent = (ratings: [typeof ben, number | null][]): HistoryItem => ({ ...item('s', 'S'), direction: 'sent', ratings: ratings.map(([w, rating]) => ({ who: w, rating, listened: true })) });

  it('gives you your rating on one you were sent, and none on your own pick', () => {
    expect(yourRating(item('a', 'A', { ratings: [[4, true]] }))).toBe(4);
    expect(yourRating(item('a', 'A', { ratings: [[null, true]] }))).toBeNull();
    expect(yourRating(sent([[ben, 5]]))).toBeNull();
  });

  it('names one other rater, averages several, and ignores unrated ones', () => {
    expect(othersRating(sent([[ben, 5], [cy, null]]))).toEqual({ kind: 'one', name: 'Ben', rating: 5 });
    expect(othersRating(sent([[ben, 5], [cy, 4]]))).toEqual({ kind: 'average', average: 4.5, count: 2 });
    expect(othersRating(sent([[ben, null]]))).toBeNull();
  });

  it('reads the others of a received rec from otherRatings, never from your own rating', () => {
    const got = { ...item('r', 'R', { ratings: [[3, true]] }), otherRatings: [{ who: ben, rating: 5 }] };
    expect(othersRating(got)).toEqual({ kind: 'one', name: 'Ben', rating: 5 });
    expect(othersRating(item('r', 'R', { ratings: [[3, true]] }))).toBeNull();
  });
});

describe('showShelfTools', () => {
  const plain = { filter: 'all', filters: NO_FILTERS, sort: 'newest' as const };
  it('waits until there is enough on the shelf to filter', () => {
    expect(showShelfTools(SHELF_TOOLS_FROM - 1, plain)).toBe(false);
    expect(showShelfTools(SHELF_TOOLS_FROM, plain)).toBe(true);
  });
  it('stays while anything is filtered or sorted, however little is left', () => {
    expect(showShelfTools(1, { ...plain, filter: 'sent' })).toBe(true);
    expect(showShelfTools(1, { ...plain, filters: { ...NO_FILTERS, person: 'u' } })).toBe(true);
    expect(showShelfTools(1, { ...plain, filters: { ...NO_FILTERS, rating: 'five' } })).toBe(true);
    expect(showShelfTools(1, { ...plain, sort: 'title' })).toBe(true);
  });
});
