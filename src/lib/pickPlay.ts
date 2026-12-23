/**
 * What pressing play on a pick does (the record on Today, PlayRow.tsx). It starts what the pick plays
 * in the app (an episode's audio file, or an album through Apple Music once it's allowed), and the
 * bar above the tab bar then holds the controls (MiniPlayer, AppleMiniPlayer). A pick that only plays
 * in a service's embedded player, which a button can't drive, opens its page, where that player is.
 * A pick with no player has no button.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { appleAlbumId, applePlayback } from '../../shared/appleMusic';
import { playerFor } from '../../shared/embed';
import { recPath } from '../../shared/recPath';
import type { Album, Me } from '../../shared/types';
import { pauseAppleMusic, playAppleAlbum, resumeAppleMusic, useAppleAccess, useApplePlayer } from './appleMusic';
import { setAppleNowPlaying } from './appleNowPlaying';
import { notify } from './confirm';
import { usePlayer } from './player';

export type Playable = Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links'>;

export interface PickPlay {
  playing: boolean;
  press: () => void;
  /** What the button is called for screen readers. */
  label: string;
}

/** What the play button does for this pick, or null where there is nothing to play. `onFail` replaces the message when Apple Music won't play it (the album's page shows its other player instead). */
export function usePickPlay(recId: string, album: Playable, me: Pick<Me, 'service' | 'podcastService'>, onFail?: () => void): PickPlay | null {
  const player = playerFor(album, me);
  const episode = usePlayer();
  const albumId = appleAlbumId(album.links.appleMusic);
  const access = useAppleAccess();
  const native = player?.type === 'embed' && player.source === 'Apple Music' && album.kind === 'album' && applePlayback(albumId, access) === 'native';
  const apple = useApplePlayer(native ? albumId : null);
  const [busy, setBusy] = useState(false);
  if (!player) return null;
  const open = { playing: false, press: () => router.push(recPath(recId, 'player')), label: `Play ${album.title}. Opens the player.` };
  if (player.type === 'audio') {
    const track = { recId, url: player.url, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl };
    const mine = episode.track?.recId === recId && episode.track.url === player.url;
    return { playing: mine && episode.playing, press: () => (mine ? episode.toggle() : episode.load(track)), label: mine && episode.playing ? 'Pause' : `Play ${album.title}` };
  }
  if (native && albumId) {
    const playing = !!apple?.mine && apple.playing;
    const press = async () => {
      if (busy) return;
      if (apple?.mine) {
        if (playing) pauseAppleMusic();
        else await resumeAppleMusic();
        return;
      }
      setBusy(true);
      try {
        // One thing plays at a time: an episode in our own player stops for the album.
        episode.stop();
        await playAppleAlbum(albumId, 0);
        setAppleNowPlaying({ recId, albumId, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl });
      } catch {
        if (onFail) onFail();
        else notify("Couldn't play this album here", 'Playing it here needs an active Apple Music subscription. Open the album to use the player there.');
      } finally {
        setBusy(false);
      }
    };
    return { playing, press: () => void press(), label: playing ? 'Pause' : `Play ${album.title}` };
  }
  return open;
}
