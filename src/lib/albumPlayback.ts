/**
 * An album playing in the app through Apple Music, as its track list drives it: tap a track to play
 * from there. Null wherever the album isn't playable here (not an Apple Music listener, Apple Music
 * not allowed yet, the web), so the list stays a plain list. The player card is gone once it is
 * playing: the current track's row carries the controls (src/ui/AlbumTrackControls.tsx).
 */
import { useCallback, useRef, useState } from 'react';
import { appleAlbumId, applePlayback, currentTrackIndex } from '../../shared/appleMusic';
import { playerFor } from '../../shared/embed';
import type { Album, Me } from '../../shared/types';
import { pauseAppleMusic, playAppleAlbum, resumeAppleMusic, skipAppleMusic, useAppleAccess, useApplePlayer } from './appleMusic';
import { setAppleNowPlaying } from './appleNowPlaying';
import { notify } from './confirm';
import { usePlayer } from './player';

type PlayerRead = NonNullable<ReturnType<typeof useApplePlayer>>;

export interface AlbumPlayback {
  /** The player's state while it holds this album, else null. */
  current: PlayerRead | null;
  /** The playing track's place in the album, -1 when it isn't one of its tracks. */
  index: number;
  busy: boolean;
  playTrack: (index: number) => void;
  toggle: () => void;
  skip: (by: 1 | -1) => void;
}

export function useAlbumPlayback(recId: string, album: Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links' | 'tracks'>, me: Pick<Me, 'service' | 'podcastService'>): AlbumPlayback | null {
  const episode = usePlayer();
  const access = useAppleAccess();
  const [busy, setBusy] = useState(false);
  const tapped = useRef(-1);
  const player = playerFor(album, me);
  const albumId = album.kind === 'album' && player?.type === 'embed' && player.source === 'Apple Music' ? appleAlbumId(album.links.appleMusic) : null;
  const native = applePlayback(albumId, access) === 'native';
  const p = useApplePlayer(native ? albumId : null);
  const { title, artist, artworkUrl } = album;

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      notify("Couldn't play this album here", 'Playing it here needs an active Apple Music subscription. You can still use Open in Apple Music.');
    } finally {
      setBusy(false);
    }
  }, []);

  if (!native || !albumId) return null;
  const current = p?.mine ? p : null;
  return {
    current,
    index: current ? currentTrackIndex(album.tracks.map((t) => t.title), current.title, tapped.current) : -1,
    busy,
    playTrack: (index) =>
      void run(async () => {
        // One thing plays at a time: an episode in our own player stops for the album.
        episode.stop();
        tapped.current = index;
        await playAppleAlbum(albumId, index);
        setAppleNowPlaying({ recId, albumId, title, artist, artworkUrl });
      }),
    toggle: () => {
      if (current?.playing) pauseAppleMusic();
      else void run(resumeAppleMusic);
    },
    skip: (by) => void run(() => skipAppleMusic(by)),
  };
}
