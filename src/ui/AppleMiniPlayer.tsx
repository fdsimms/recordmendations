/**
 * The bar above the tabs while an album plays through Apple Music (AppleMusicAlbumPlayer): tap it to
 * open the pick, the current song's title,
 * the button to pause or play, previous and next song, and it can be closed while paused. It shows on every screen,
 * the pick's own page and the record player included (PlayerBars.tsx). It goes away by itself when Apple Music has nothing queued.
 */
import { usePathname } from 'expo-router';
import React, { useEffect } from 'react';
import { pauseAppleMusic, resumeAppleMusic, skipAppleMusic, stopAppleMusic, useApplePlayer } from '../lib/appleMusic';
import { useAppleNowPlaying } from '../lib/appleNowPlaying';
import { MiniBar, openPick } from './MiniPlayer';

export function AppleMiniPlayer() {
  const now = useAppleNowPlaying();
  const p = useApplePlayer(now?.albumId ?? null);
  const path = usePathname();
  // Nothing queued any more (the album ended, or something else took the player): drop the bar.
  const gone = !!now && !!p && !p.mine;
  useEffect(() => {
    if (gone) stopAppleMusic();
  }, [gone]);
  if (!now || !p?.mine) return null;
  const fraction = p.duration > 0 ? p.position / p.duration : 0;
  return (
    <MiniBar
      // The song that's on. The album's title stands in while the player has none.
      title={p.title || now.title}
      openLabel={p.title ? `${p.title}. Open ${now.title}` : undefined}
      artist={now.artist}
      artworkUrl={now.artworkUrl}
      playing={p.playing}
      fraction={fraction}
      onOpen={() => openPick(now.recId, path)}
      onToggle={() => (p.playing ? pauseAppleMusic() : void resumeAppleMusic().catch(() => undefined))}
      back={{ label: 'Previous song', icon: 'skipPrevious', onPress: () => void Promise.resolve(skipAppleMusic(-1)).catch(() => undefined) }}
      forward={{ label: 'Next song', icon: 'skipNext', onPress: () => void Promise.resolve(skipAppleMusic(1)).catch(() => undefined) }}
      onClose={stopAppleMusic}
    />
  );
}
