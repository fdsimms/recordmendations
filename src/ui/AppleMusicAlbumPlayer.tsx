/**
 * An album for someone who listens in Apple Music. Once Apple Music is allowed it plays in the app
 * through MusicKit, on their subscription, with the lock screen's controls and the track list's (Rec.tsx). Before that
 * it is Apple's embedded player with an offer to allow Apple Music, and wherever MusicKit can't play
 * it (no subscription, not on the iPhone app, a denied permission) it stays the embedded player, so
 * there's always something to press. `embed` is the embedded player, drawn by MediaPlayer.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { appleAlbumId, applePlayback } from '../../shared/appleMusic';
import type { Album } from '../../shared/types';
import { askAppleMusic, playAppleAlbum, useAppleAccess, useApplePlayer } from '../lib/appleMusic';
import { setAppleNowPlaying } from '../lib/appleNowPlaying';
import { usePlayer } from '../lib/player';
import { Button, T } from './kit';
import { space } from './theme';

export function AppleMusicAlbumPlayer({ recId, album, embed }: { recId: string; album: Pick<Album, 'links' | 'title' | 'artist' | 'artworkUrl'>; embed: React.ReactNode }) {
  const albumId = appleAlbumId(album.links.appleMusic);
  const access = useAppleAccess();
  const mode = applePlayback(albumId, access);
  if (mode === 'embed' || !albumId) return <>{embed}</>;
  if (mode === 'offer') {
    return (
      <View style={{ gap: space.md }}>
        {embed}
        <Button label="Play the whole album here" kind="secondary" icon="play" onPress={() => void askAppleMusic()} style={{ alignSelf: 'flex-start' }} />
        <T v="small" soft>
          Uses your Apple Music subscription.
        </T>
      </View>
    );
  }
  return <NativeAlbum recId={recId} albumId={albumId} album={album} embed={embed} />;
}

function NativeAlbum({ recId, albumId, album, embed }: { recId: string; albumId: string; album: Pick<Album, 'title' | 'artist' | 'artworkUrl'>; embed: React.ReactNode }) {
  const episode = usePlayer();
  const p = useApplePlayer(albumId);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      // One thing plays at a time: an episode in our own player stops for the album.
      episode.stop();
      await playAppleAlbum(albumId, 0);
      setAppleNowPlaying({ recId, albumId, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl });
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.md }}>
      {/* Once it plays, the track list below holds the controls (AlbumTrackControls). */}
      {!p?.mine ? <Button label="Play album" icon="play" onPress={() => void start()} busy={busy} /> : null}
      {failed ? (
        <View style={{ gap: 2 }}>
          <T>Couldn't play this album here.</T>
          <T v="small" soft>
            Playing it here needs an active Apple Music subscription. The player below still works.
          </T>
        </View>
      ) : null}
      {failed ? embed : null}
    </View>
  );
}
