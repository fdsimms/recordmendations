/**
 * "Add favorites to an Apple Music playlist" (Settings, iPhone only, off until turned on, kept on this
 * phone). Every place that saves favorite tracks calls `keepPlaylist` with what they were and what
 * they are now, after the server has taken the change. The playlist only ever follows changes made on
 * this phone while the switch is on.
 */
import { useEffect, useState } from 'react';
import { appleMusicNative } from '../../modules/apple-music';
import { appleAlbumId } from '../../shared/appleMusic';
import { catalogSongs, entriesToKeep, PLAYLIST_NAME, songsToAdd } from '../../shared/favoritesPlaylist';
import type { Album } from '../../shared/types';
import { messageOf } from './api';
import { appleMusicAccess, appleMusicAvailable, DENIED_COPY } from './appleMusic';
import { notify } from './confirm';
import { storage } from './storage';

const ON_KEY = 'favoritesPlaylistOn';
const ID_KEY = 'favoritesPlaylistId';

/** False on the web, and in a build made before the playlist was added. */
export const playlistAvailable = appleMusicAvailable && !!appleMusicNative!.createPlaylist;

/** The playlist's id and songs, making it first if there's none yet or it was deleted. */
async function playlist() {
  const id = await storage.get(ID_KEY);
  const songs = id ? await appleMusicNative!.playlistSongs(id) : null;
  if (id && songs) return { id, songs };
  const made = await appleMusicNative!.createPlaylist(PLAYLIST_NAME);
  await storage.set(ID_KEY, made);
  return { id: made, songs: [] };
}

export function useFavoritesPlaylist(): [boolean, (on: boolean) => Promise<void>] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void storage.get(ON_KEY).then((v) => setOn(v === '1'));
  }, []);
  /** Turning it on makes the playlist right away, so a phone that can't says so here. Turning it off leaves the playlist. */
  const set = async (next: boolean) => {
    if (next) {
      await playlist();
      await storage.set(ON_KEY, '1');
    } else await storage.remove(ON_KEY);
    setOn(next);
  };
  return [on, set];
}

async function apply(album: Album, added: string[], removed: string[]) {
  if ((await storage.get(ON_KEY)) !== '1') return;
  if (appleMusicAccess() !== 'authorized') throw new Error(DENIED_COPY);
  const albumId = appleAlbumId(album.links.appleMusic);
  if (!albumId) throw new Error("We don't know which album this is in Apple Music.");
  const catalog = await appleMusicNative!.albumSongs(albumId);
  const out = catalogSongs(removed, album.tracks, catalog.songs);
  const into = catalogSongs(added, album.tracks, catalog.songs);
  if (out.found.length) {
    const { id, songs } = await playlist();
    const keep = entriesToKeep(songs, out.found, catalog.album);
    if (keep.length < songs.length) await appleMusicNative!.keepInPlaylist(id, keep, songs.length);
  }
  if (into.found.length) {
    const { id, songs } = await playlist();
    const fresh = songsToAdd(songs, into.found, catalog.album);
    if (fresh.length) await appleMusicNative!.addToPlaylist(id, albumId, fresh.map((s) => s.id));
  }
  if (into.missing.length) throw new Error(`Apple Music doesn't list ${into.missing.join(', ')} on this album.`);
}

/** One change at a time, so two quick taps can't both read the playlist before either has written it. */
let queue: Promise<void> = Promise.resolve();

export function keepPlaylist(album: Album, before: string[], after: string[]) {
  const added = after.filter((k) => !before.includes(k));
  const removed = before.filter((k) => !after.includes(k));
  if (!playlistAvailable || (!added.length && !removed.length)) return;
  queue = queue.then(() => apply(album, added, removed)).catch((e) => notify("Saved, but your Apple Music playlist didn't change", messageOf(e)));
}
