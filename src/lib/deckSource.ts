/**
 * What the record player (src/ui/turntable) plays through, for the two things that play in the app:
 * an album through Apple Music, on as many sides as it has, and an episode with an audio file, on one.
 * Null for a pick that only plays in a service's own player, which can't be followed or moved.
 */
import { useEffect, useMemo, useState } from 'react';
import { playerFor } from '../../shared/embed';
import { oneSide, sidesOf, songAt, spotOf, type Playing, type Side, type Spot } from '../../shared/turntable';
import type { Album, Me } from '../../shared/types';
import { useAlbumPlayback } from './albumPlayback';
import { pauseAppleMusic } from './appleMusic';
import { savedPosition, usePlayer } from './player';

export interface DeckSource {
  sides: Side[];
  /** What it's doing now, or null when this pick isn't what's loaded. */
  now: Playing | null;
  /** Where play starts it, once that's known. */
  left: Spot | null;
  /** Plays from there. False when it couldn't, once the person has been told. */
  play: (spot: Spot) => Promise<boolean>;
  pause: () => void;
}

type Services = Pick<Me, 'service' | 'podcastService'>;

const START: Spot = { side: 0, t: 0 };

export function useDeckSource(recId: string, album: Album, me: Services): DeckSource | null {
  const asAlbum = useAlbumSource(recId, album, me);
  const asEpisode = useEpisodeSource(recId, album, me);
  return asAlbum ?? asEpisode;
}

function useAlbumSource(recId: string, album: Album, me: Services): DeckSource | null {
  const playback = useAlbumPlayback(recId, album, me);
  const { tracks } = album;
  const sides = useMemo(() => sidesOf(tracks), [tracks]);
  if (!playback || !sides.length) return null;
  const { current, index } = playback;
  return {
    sides,
    now: current && { playing: current.playing, spot: spotOf(sides, index, current.position) },
    left: START,
    play: ({ side, t }) => {
      const song = songAt(sides[side], t);
      return playback.playFrom(song.index, t - song.at);
    },
    pause: pauseAppleMusic,
  };
}

function useEpisodeSource(recId: string, album: Album, me: Services): DeckSource | null {
  const p = usePlayer();
  const player = playerFor(album, me);
  const url = player?.type === 'audio' ? player.url : null;
  const mine = !!url && p.track?.recId === recId && p.track.url === url;
  const length = mine && p.duration > 0 ? p.duration : (album.durationMs ?? 0) / 1000;
  const sides = useMemo(() => oneSide(length), [length]);
  const [left, setLeft] = useState<Spot | null>(null);
  useEffect(() => {
    if (!url) return;
    let here = true;
    void savedPosition(recId).then((t) => here && setLeft({ side: 0, t }));
    return () => {
      here = false;
    };
  }, [recId, url]);
  if (!url) return null;
  return {
    sides,
    now: mine ? { playing: p.playing, spot: { side: 0, t: p.position } } : null,
    left,
    play: ({ t }) => {
      p.load({ recId, url, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl }, t);
      return Promise.resolve(true);
    },
    pause: p.pause,
  };
}
