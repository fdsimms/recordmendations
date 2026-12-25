/**
 * An album playing in the app through Apple Music, as its track list drives it: tap a track to play
 * from there. Null wherever the album isn't playable here (not an Apple Music listener, Apple Music
 * not allowed yet, the web), so the list stays a plain list. The player card is gone once it is
 * playing: the current track's row carries the controls (src/ui/AlbumTrackControls.tsx).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { appleAlbumId, applePlayback, currentTrackIndex } from '../../shared/appleMusic';
import { playerFor } from '../../shared/embed';
import type { Album, Me } from '../../shared/types';
import { pauseAppleMusic, playAppleAlbum, resumeAppleMusic, seekAppleMusic, skipAppleMusic, useAppleAccess, useApplePlayer } from './appleMusic';
import { setAppleNowPlaying } from './appleNowPlaying';
import { setAppleRefused } from './appleRefused';
import { notify } from './confirm';
import { usePlayer } from './player';

type PlayerRead = NonNullable<ReturnType<typeof useApplePlayer>>;

export interface AlbumPlayback {
  /** The player's state while it holds this album, else null. */
  current: PlayerRead | null;
  /** The playing track's place in the album, -1 when it isn't one of its tracks. */
  index: number;
  busy: boolean;
  /** The track that was tapped and isn't playing yet, else -1. */
  starting: number;
  playTrack: (index: number) => void;
  /** Plays that track from that second. False when it couldn't, once the person has been told. */
  playFrom: (index: number, seconds: number) => Promise<boolean>;
  toggle: () => void;
  skip: (by: 1 | -1) => void;
}

export function useAlbumPlayback(recId: string, album: Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links' | 'tracks'>, me: Pick<Me, 'service' | 'podcastService'>): AlbumPlayback | null {
  const episode = usePlayer();
  const access = useAppleAccess();
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(-1);
  /** The track last tapped or heard, which says which one it is when two share a title. */
  const heard = useRef(-1);
  const player = playerFor(album, me);
  const albumId = album.kind === 'album' && player?.type === 'embed' && player.source === 'Apple Music' ? appleAlbumId(album.links.appleMusic) : null;
  const native = applePlayback(albumId, access) === 'native';
  const p = useApplePlayer(native ? albumId : null);
  const { title, artist, artworkUrl } = album;

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      return true;
    } catch {
      notify("Couldn't play this album here", 'Playing it here needs an active Apple Music subscription. You can still use Open in Apple Music.');
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const current = p?.mine ? p : null;
  const index = current ? currentTrackIndex(album.tracks.map((t) => t.title), current.title, heard.current) : -1;
  useEffect(() => {
    if (index >= 0) heard.current = index;
  }, [index]);
  if (!native || !albumId) return null;
  const start = async (track: number, seconds: number) => {
    setStarting(track);
    const ok = await run(async () => {
      // One thing plays at a time: an episode in our own player stops for the album.
      episode.stop();
      heard.current = track;
      await playAppleAlbum(albumId, track, seconds);
      setAppleNowPlaying({ recId, albumId, title, artist, artworkUrl });
    });
    setStarting((now) => (now === track ? -1 : now));
    if (!ok) setAppleRefused(albumId);
    return ok;
  };
  return {
    current,
    index,
    busy,
    starting,
    playTrack: (track) => void start(track, 0),
    playFrom: (track, seconds) => {
      if (!current || index !== track) return start(track, seconds);
      return run(async () => {
        seekAppleMusic(seconds);
        await resumeAppleMusic();
      });
    },
    toggle: () => {
      if (current?.playing) pauseAppleMusic();
      else void run(resumeAppleMusic);
    },
    skip: (by) => void run(() => skipAppleMusic(by)),
  };
}
