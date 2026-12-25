/**
 * What pressing play on a pick does (the record on Today, PlayRow.tsx). It starts what the pick plays
 * in the app (an episode's audio file, or an album through Apple Music once it's allowed), and the
 * bar above the tab bar then holds the controls (MiniPlayer, AppleMiniPlayer). A pick that only plays
 * in a service's embedded player, which a button can't drive, opens its page, where that player is.
 * A pick with no player has no button. With the players on (Settings), pressing play opens the one the
 * pick goes on (src/screens/Play.tsx): the record player, the tape deck or the TV. So does pressing it again.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { appleAlbumId, applePlayback } from '../../shared/appleMusic';
import { playerFor, youtubeId } from '../../shared/embed';
import { recPath } from '../../shared/recPath';
import type { Album, Me } from '../../shared/types';
import { pauseAppleMusic, playAppleAlbum, resumeAppleMusic, useAppleAccess, useApplePlayer } from './appleMusic';
import { setAppleNowPlaying } from './appleNowPlaying';
import { notify } from './confirm';
import { usePlayer } from './player';

/** Not every answer that names an album brings its songs. */
export type Playable = Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links'> & Partial<Pick<Album, 'tracks'>>;

/** What a pick can go on. */
export type Deck = 'record' | 'tape' | 'tv';
export const DECK_NAMES: Record<Deck, string> = { record: 'record player', tape: 'tape deck', tv: 'TV' };

export interface PickPlay {
  playing: boolean;
  /** Pressed, and not playing yet. */
  busy?: boolean;
  press: () => void;
  /** What the button is called for screen readers. */
  label: string;
  /** The one it opens, if it opens one. */
  deck?: Deck;
  /** Opens the record player or the tape deck without starting anything, so its link is there playing or not. */
  open?: () => void;
}

/** `start`: it starts by itself once it has opened. */
const openDeck = (deck: Deck, id: string, start: boolean) => router.push({ pathname: '/play/[id]', params: { id, ...(start ? { start: '1' } : {}), ...(deck === 'record' ? {} : { [deck]: '1' }) } });

/** What the play button does for this pick, or null where there is nothing to play. `onFail` replaces the message when Apple Music won't play it (the album's page shows its other player instead). */
export function usePickPlay(recId: string, album: Playable, me: Pick<Me, 'service' | 'podcastService' | 'recordPlayer'>, onFail?: () => void): PickPlay | null {
  const player = playerFor(album, me);
  const episode = usePlayer();
  const albumId = appleAlbumId(album.links.appleMusic);
  const access = useAppleAccess();
  const native = player?.type === 'embed' && player.source === 'Apple Music' && album.kind === 'album' && applePlayback(albumId, access) === 'native';
  const apple = useApplePlayer(native ? albumId : null);
  const [busy, setBusy] = useState(false);
  if (!player) return null;
  const open = { playing: false, press: () => router.push(recPath(recId, 'player')), label: `Play ${album.title}. Opens the player.` };
  const onDeck = (deck: Deck, playing: boolean, first?: () => void): PickPlay => ({
    playing,
    deck,
    // The TV never counts as playing here, so it has no link beside its button.
    open: deck === 'tv' ? undefined : () => openDeck(deck, recId, false),
    press: () => {
      if (!playing) first?.();
      openDeck(deck, recId, !playing);
    },
    label: playing ? `Open the ${DECK_NAMES[deck]}` : `${deck === 'tv' ? 'Watch' : 'Play'} ${album.title} on the ${DECK_NAMES[deck]}`,
  });
  if (me.recordPlayer && youtubeId(album)) return onDeck('tv', false);
  if (player.type === 'audio') {
    const track = { recId, url: player.url, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl };
    const mine = episode.track?.recId === recId && episode.track.url === player.url;
    const playing = mine && episode.playing;
    // A browser only starts a sound in the click that asked for it, so there it's playing by the time the tape deck opens.
    if (me.recordPlayer) return onDeck('tape', playing, () => Platform.OS === 'web' && episode.load(track));
    return { playing, busy: mine && episode.waiting, press: () => (mine ? episode.toggle() : episode.load(track)), label: playing ? 'Pause' : `Play ${album.title}` };
  }
  if (native && albumId) {
    const playing = !!apple?.mine && apple.playing;
    // Without its songs there's nothing to put on a record.
    if (me.recordPlayer && album.tracks?.length !== 0) return onDeck('record', playing);
    const press = async () => {
      if (busy) return;
      if (apple?.mine) {
        if (playing) pauseAppleMusic();
        else {
          setBusy(true);
          await resumeAppleMusic().finally(() => setBusy(false));
        }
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
    return { playing, busy, press: () => void press(), label: playing ? 'Pause' : `Play ${album.title}` };
  }
  return open;
}
