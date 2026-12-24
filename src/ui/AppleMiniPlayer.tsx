/**
 * The bar above the tabs while an album plays through Apple Music (AppleMusicAlbumPlayer): tap it to
 * open the pick, the button to pause or play, previous and next song, and it can be closed while paused. Hidden on the pick's own
 * page, which has the full controls, and on the record player. It goes away by itself when Apple Music has nothing queued.
 */
import { router, usePathname } from 'expo-router';
import React, { useEffect } from 'react';
import { pauseAppleMusic, resumeAppleMusic, skipAppleMusic, stopAppleMusic, useApplePlayer } from '../lib/appleMusic';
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
  if (!now || !p?.mine || path.startsWith('/play/') || path === `/rec/${now.recId}`) return null;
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
      back={{ label: 'Previous song', icon: 'skipPrevious', onPress: () => void Promise.resolve(skipAppleMusic(-1)).catch(() => undefined) }}
      forward={{ label: 'Next song', icon: 'skipNext', onPress: () => void Promise.resolve(skipAppleMusic(1)).catch(() => undefined) }}
      onClose={stopAppleMusic}
    />
  );
}
