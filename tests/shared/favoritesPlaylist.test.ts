import { describe, expect, test } from 'vitest';
import { catalogSongs, entriesToKeep, songsToAdd } from '../../shared/favoritesPlaylist.ts';

const track = (number: number, title: string, disc = 1) => ({ disc, number, title, ms: null });
const song = (number: number, title: string, disc = 1) => ({ id: `${disc}${number}`, disc, number, title });

describe('the favorites playlist', () => {
  test('finds a song by title when Apple numbers the album differently', () => {
    const got = catalogSongs(['1-1', '1-2'], [track(1, 'Walk On'), track(2, 'Gone')], [song(1, 'Intro'), song(2, 'Walk On (Remastered)')]);
    expect(got.found.map((s) => s.title)).toEqual(['Walk On (Remastered)']);
    expect(got.missing).toEqual(['Gone']);
  });

  test('uses the place to choose between songs with one title', () => {
    const got = catalogSongs(['1-3'], [track(3, 'Reprise')], [song(1, 'Reprise'), song(3, 'Reprise')]);
    expect(got.found.map((s) => s.number)).toEqual([3]);
  });

  test('never adds a song twice, and takes out only the one asked for', () => {
    const entries = [
      { title: 'A', album: 'One', disc: 1, number: 1 },
      { title: 'A', album: 'Two', disc: 1, number: 1 },
    ];
    expect(songsToAdd(entries, [song(1, 'A'), song(2, 'B')], 'One').map((s) => s.title)).toEqual(['B']);
    expect(entriesToKeep(entries, [song(1, 'A')], 'One')).toEqual([1]);
  });
});
