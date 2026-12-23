import { describe, expect, it } from 'vitest';
import { activeFilterCount, isNew, listenedTo, matchesFilters, NO_FILTERS, scoreOf, SHELF_TOOLS_FROM, showShelfTools, sortShelf, tileRows } from '../../shared/shelf.ts';
import type { AlbumKind, HistoryItem } from '../../shared/types.ts';

const who = { id: 'u', name: 'Josh' } as HistoryItem['from'];
const SAID = { listenedAt: null, reviewedAt: null, note: '', favoriteTracks: [] };
function item(id: string, title: string, o: { kind?: AlbumKind; artist?: string; ratings?: [number | null, boolean][] } = {}): HistoryItem {
  return {
    recId: id, direction: 'received', dayKey: '2026-12-01', groupId: 'g', groupName: 'G',
    album: { id, kind: o.kind ?? 'album', title, artist: o.artist ?? 'Artist', artworkUrl: null, year: null },
    from: who, to: null, commentCount: 0, otherRatings: [], ratingsOn: true, hiddenReviews: 0,
    ratings: (o.ratings ?? []).map(([rating, listened]) => ({ who, rating, listened, review: SAID })),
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

describe('isNew', () => {
  it('is what you were sent and have neither played nor rated', () => {
    expect(isNew(item('a', 'A', { ratings: [[null, false]] }))).toBe(true);
    expect(isNew(item('a', 'A', { ratings: [[null, true]] }))).toBe(false);
    expect(isNew(item('a', 'A', { ratings: [[4, false]] }))).toBe(false);
    expect(isNew({ ...item('a', 'A', { ratings: [[null, false]] }), direction: 'sent' })).toBe(false);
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

describe('tileRows', () => {
  const ben = { id: 'b', name: 'Ben' } as HistoryItem['from'];
  const cy = { id: 'c', name: 'Cy' } as HistoryItem['from'];
  const dee = { id: 'd', name: 'Dee' } as HistoryItem['from'];
  const r = (w: typeof ben, rating: number | null) => ({ who: w, rating, listened: true, review: SAID });
  const sent = (...ratings: ReturnType<typeof r>[]): HistoryItem => ({ ...item('s', 'S'), direction: 'sent', ratings });
  const kinds = (h: HistoryItem) => tileRows(h).map((row) => row.kind);

  it('shows nothing when the group has ratings off, whoever has or hasn\'t rated', () => {
    expect(tileRows({ ...sent(r(ben, null)), ratingsOn: false })).toEqual([]);
    expect(tileRows({ ...item('a', 'A', { ratings: [[null, true]] }), ratingsOn: false, hiddenReviews: 2 })).toEqual([]);
  });

  it('puts your rating first on a pick you were sent, and nothing until you rate it', () => {
    expect(tileRows(item('a', 'A', { ratings: [[4, true]] }))).toEqual([{ kind: 'rated', mine: true, rater: { who, rating: 4, review: SAID } }]);
    expect(tileRows(item('a', 'A', { ratings: [[null, true]] }))).toEqual([]);
  });

  it('gives you no row on your own pick, which you don\'t rate', () => {
    expect(kinds(sent(r(ben, 5)))).toEqual(['rated']);
    expect(tileRows(sent(r(ben, 5)))[0]).toMatchObject({ mine: false, rater: { who: ben } });
  });

  it('names one other rater and averages several', () => {
    expect(tileRows(sent(r(ben, 5), r(cy, null)))).toEqual([{ kind: 'rated', mine: false, rater: { who: ben, rating: 5, review: SAID } }]);
    const group = tileRows(sent(r(ben, 5), r(cy, 4), r(dee, null)));
    expect(group).toHaveLength(1);
    expect(group[0]).toMatchObject({ kind: 'group', average: 4.5 });
  });

  it('says nothing about a pick nobody has rated', () => {
    expect(tileRows(sent(r(ben, null), r(cy, null)))).toEqual([]);
  });

  it('reads the others of a received pick from otherRatings, never from your own rating', () => {
    const got = { ...item('r', 'R', { ratings: [[3, true]] }), otherRatings: [{ who: ben, rating: 5, review: SAID }] };
    expect(kinds(got)).toEqual(['rated', 'rated']);
    expect(tileRows(got)[1]).toMatchObject({ mine: false, rater: { who: ben } });
    expect(kinds(item('r', 'R', { ratings: [[3, true]] }))).toEqual(['rated']);
  });

  it('says that reviews are held back instead of leaving them out', () => {
    expect(tileRows({ ...item('r', 'R', { ratings: [[null, false]] }), hiddenReviews: 2 })).toEqual([{ kind: 'hidden', count: 2 }]);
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
