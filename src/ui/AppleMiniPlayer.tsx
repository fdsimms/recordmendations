/**
 * The bar above the tabs while an album plays through Apple Music (AppleMusicAlbumPlayer): tap it to
 * open the pick, the current song's title,
 * the button to pause or play, previous and next song, and it can be closed while paused. It shows on every screen,
 * the pick's own page and the record player included (PlayerBars.tsx). When the album ends, or something else takes the player, src/lib/upNext.tsx
 * takes it away or goes on to the next pick.
 */
import { usePathname } from 'expo-router';
import React from 'react';
import { pauseAppleMusic, resumeAppleMusic, skipAppleMusic, stopAppleMusic, useApplePlayer } from '../lib/appleMusic';
import { useAppleNowPlaying } from '../lib/appleNowPlaying';
import { MiniBar, openPick } from './MiniPlayer';

export function AppleMiniPlayer() {
  const now = useAppleNowPlaying();
  const p = useApplePlayer(now?.albumId ?? null);
  const path = usePathname();
  if (!now) return null;
  // Until it's heard from, and for the moment between this album's end and what's next, the bar stays with nothing to press.
  const on = p?.mine ? p : null;
  const playing = !!on?.playing;
  return (
    <MiniBar
      // The song that's on. The album's title stands in while the player has none.
      title={on?.title || now.title}
      openLabel={on?.title ? `${on.title}. Open ${now.title}` : undefined}
      artist={now.artist}
      artworkUrl={now.artworkUrl}
      playing={playing}
      waiting={!on}
      fraction={on && on.duration > 0 ? on.position / on.duration : 0}
      onOpen={() => openPick(now.recId, path)}
      onToggle={on ? () => (playing ? pauseAppleMusic() : void resumeAppleMusic().catch(() => undefined)) : undefined}
      back={{ label: 'Previous song', icon: 'skipPrevious', onPress: () => void Promise.resolve(skipAppleMusic(-1)).catch(() => undefined) }}
      forward={{ label: 'Next song', icon: 'skipNext', onPress: () => void Promise.resolve(skipAppleMusic(1)).catch(() => undefined) }}
      onClose={on ? stopAppleMusic : undefined}
    />
  );
}
