/**
 * The Apple Music playlist of favorite songs: which catalog songs a heart means, and which of the
 * playlist's entries to keep when one is taken away. The phone does the reading and writing
 * (modules/apple-music); what goes in or out is decided here, so it's tested.
 */
import { currentTrackIndex } from './appleMusic.ts';
import { trackKey, type Track } from './types.ts';

export const PLAYLIST_NAME = 'Recordmendations';

/** A song as Apple's catalog lists it on an album. */
export interface CatalogSong {
  id: string;
  disc: number;
  number: number;
  title: string;
}

/** A song already in the playlist. Disc and number are 0 when Apple doesn't say. */
export interface PlaylistSong {
  title: string;
  album: string;
  disc: number;
  number: number;
}

/**
 * Apple's songs for these favorites (`trackKey`s of our own track list). Apple's list can be numbered
 * differently (another edition), so the title decides, with the disc and number choosing between
 * songs that share one. `missing` holds the titles Apple's album doesn't have.
 */
export function catalogSongs(keys: string[], tracks: Track[], songs: CatalogSong[]): { found: CatalogSong[]; missing: string[] } {
  const titles = songs.map((s) => s.title);
  const found: CatalogSong[] = [];
  const missing: string[] = [];
  for (const t of tracks.filter((t) => keys.includes(trackKey(t)))) {
    const place = songs.findIndex((s) => s.disc === t.disc && s.number === t.number);
    const i = currentTrackIndex(titles, t.title, place);
    if (i < 0) missing.push(t.title);
    else found.push(songs[i]!);
  }
  return { found, missing };
}

const same = (entry: PlaylistSong, song: CatalogSong, album: string) =>
  entry.album === album && entry.title === song.title && (!entry.number || (entry.number === song.number && entry.disc === song.disc));

/** The songs not in the playlist yet, so hearting one twice doesn't list it twice. */
export const songsToAdd = (entries: PlaylistSong[], songs: CatalogSong[], album: string) => songs.filter((s) => !entries.some((e) => same(e, s, album)));

/** Which entries (by place) stay once these songs are taken out. */
export const entriesToKeep = (entries: PlaylistSong[], songs: CatalogSong[], album: string) =>
  entries.flatMap((e, i) => (songs.some((s) => same(e, s, album)) ? [] : [i]));
