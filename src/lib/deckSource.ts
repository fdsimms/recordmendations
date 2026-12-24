/**
 * What the record player (src/ui/turntable) plays through: an album through Apple Music, on as many
 * sides as it has. Null for an album that only plays in a service's own player, which can't be followed or moved.
 */
import { useMemo } from 'react';
import { sidesOf, songAt, spotOf, type Playing, type Side, type Spot } from '../../shared/turntable';
import type { Album, Me } from '../../shared/types';
import { useAlbumPlayback } from './albumPlayback';
import { pauseAppleMusic } from './appleMusic';

export interface DeckSource {
  sides: Side[];
  /** What it's doing now, or null when this pick isn't what's loaded. */
  now: Playing | null;
  /** Plays from there. False when it couldn't, once the person has been told. */
  play: (spot: Spot) => Promise<boolean>;
  pause: () => void;
}

type Services = Pick<Me, 'service' | 'podcastService'>;

export function useDeckSource(recId: string, album: Album, me: Services): DeckSource | null {
  const playback = useAlbumPlayback(recId, album, me);
  const { tracks } = album;
  const sides = useMemo(() => sidesOf(tracks), [tracks]);
  if (!playback || !sides.length) return null;
  const { current, index } = playback;
  return {
    sides,
    now: current && { playing: current.playing, spot: spotOf(sides, index, current.position) },
    play: ({ side, t }) => {
      const song = songAt(sides[side], t);
      return playback.playFrom(song.index, t - song.at);
    },
    pause: pauseAppleMusic,
  };
}
