/**
 * The bar above the tabs while an album plays through Apple Music (AppleMusicAlbumPlayer): tap it to
 * open the pick, the button to pause or play, and it can be closed while paused. Hidden on the pick's own
 * page, which has the full controls. It goes away by itself when Apple Music has nothing queued.
 */
import { router, usePathname } from 'expo-router';
import React, { useEffect } from 'react';
import { pauseAppleMusic, resumeAppleMusic, stopAppleMusic, useApplePlayer } from '../lib/appleMusic';
import { useAppleNowPlaying } from '../lib/appleNowPlaying';
import { MiniBar } from './MiniPlayer';

export function AppleMiniPlayer() {
  const now = useAppleNowPlaying();
  const p = useApplePlayer(now?.albumId ?? null);
  const path = usePathname();
  // Nothing queued any more (the album ended, or something else took the player): drop the bar.
  const gone = !!now && !!p && !p.mine;
  useEffect(() => {
    if (gone) stopAppleMusic();
  }, [gone]);
  if (!now || !p?.mine || path === `/rec/${now.recId}`) return null;
  const fraction = p.duration > 0 ? p.position / p.duration : 0;
  return (
    <MiniBar
      title={now.title}
      artist={now.artist}
      artworkUrl={now.artworkUrl}
      playing={p.playing}
      fraction={fraction}
      onOpen={() => router.push(`/rec/${now.recId}`)}
      onToggle={() => (p.playing ? pauseAppleMusic() : void resumeAppleMusic().catch(() => undefined))}
      onClose={stopAppleMusic}
    />
  );
}
