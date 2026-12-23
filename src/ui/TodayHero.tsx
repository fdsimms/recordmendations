/**
 * The cover on Today when it is the only album on the page: bigger, with a play button on it. The
 * button starts what the pick plays in the app (an episode's audio file, or an album through Apple
 * Music once it's allowed), and the bar above the tab bar then holds the controls (MiniPlayer,
 * AppleMiniPlayer). A pick that only plays in a service's embedded player, which a button can't
 * drive, opens its page, where that player is. A pick with no player has no button.
 */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { appleAlbumId, applePlayback } from '../../shared/appleMusic';
import { playerFor } from '../../shared/embed';
import { heroCoverSize } from '../../shared/hero';
import { recPath } from '../../shared/recPath';
import type { Album, Me } from '../../shared/types';
import { pauseAppleMusic, playAppleAlbum, resumeAppleMusic, useAppleAccess, useApplePlayer } from '../lib/appleMusic';
import { setAppleNowPlaying } from '../lib/appleNowPlaying';
import { usePlayer } from '../lib/player';
import { notify } from '../lib/confirm';
import { AlbumArt } from './AlbumArt';
import { Icon } from './Icon';
import { tap } from './kit';
import { radius, useColors } from './theme';

const BUTTON = 60;
const EDGE = 12;

/** The cover's size on a page with one album. */
export function useHeroSize(): number {
  return heroCoverSize(useWindowDimensions().height);
}

type Playable = Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links'>;

/** What the play button does for this pick, or null where there is nothing to play. */
function useHeroPlay(recId: string, album: Playable, me: Pick<Me, 'service' | 'podcastService'>) {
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
        notify("Couldn't play this album here", 'Playing it here needs an active Apple Music subscription. Open the album to use the player there.');
      } finally {
        setBusy(false);
      }
    };
    return { playing, press: () => void press(), label: playing ? 'Pause' : `Play ${album.title}` };
  }
  return open;
}

/**
 * A cover that opens its album when tapped. Screen readers skip it, since the title beside it is a
 * button that does the same.
 */
export function CoverButton({ onPress, children }: { onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessible={false} aria-hidden tabIndex={-1}>
      {children}
    </Pressable>
  );
}

export function HeroCover({ recId, album, me, size, onOpen }: { recId: string; album: Playable; me: Pick<Me, 'service' | 'podcastService'>; size: number; onOpen?: () => void }) {
  const c = useColors();
  const play = useHeroPlay(recId, album, me);
  const wide = album.kind === 'video';
  const cover = <AlbumArt uri={album.artworkUrl} size={wide ? Math.max(size, 300) : size} wide={wide} record={album.kind === 'album'} />;
  return (
    <View>
      {onOpen ? <CoverButton onPress={onOpen}>{cover}</CoverButton> : cover}
      {play ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={play.label}
          onPress={() => {
            tap();
            play.press();
          }}
          style={({ pressed }) => ({
            position: 'absolute',
            left: (wide ? Math.max(size, 300) : size) - BUTTON - EDGE,
            bottom: EDGE,
            width: BUTTON,
            height: BUTTON,
            borderRadius: radius.pill,
            backgroundColor: c.accent,
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: c.float,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Icon name={play.playing ? 'pause' : 'play'} size={26} color={c.onAccent} fill={c.onAccent} />
        </Pressable>
      ) : null}
    </View>
  );
}
