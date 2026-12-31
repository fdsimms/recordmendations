/** Pressing play counts as listening (the owner's choice, 31 December 2026). This watches what the app is playing and marks that pick. */
import { useEffect } from 'react';
import { useAppleNowPlaying } from '../lib/appleNowPlaying';
import { markPlayed } from '../lib/played';
import { usePlayer } from '../lib/player';

export function PlayedMarker() {
  const p = usePlayer();
  const episode = p.playing && !p.waiting ? p.track?.recId : undefined;
  const album = useAppleNowPlaying()?.recId;
  useEffect(() => {
    if (episode) markPlayed(episode);
  }, [episode]);
  useEffect(() => {
    if (album) markPlayed(album);
  }, [album]);
  return null;
}
