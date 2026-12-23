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
import type { Album, Me } from '../../shared/types';
import { askAppleMusic, useAppleAccess } from '../lib/appleMusic';
import { usePickPlay } from '../lib/pickPlay';
import { FoldedPlayer } from './FoldedPlayer';
import { Button, T } from './kit';
import { PlayRow } from './PlayRow';
import { space } from './theme';

type PlayingAlbum = Pick<Album, 'kind' | 'links' | 'title' | 'artist' | 'artworkUrl'>;
type Services = Pick<Me, 'service' | 'podcastService'>;

export function AppleMusicAlbumPlayer({ recId, album, me, open, embed }: { recId: string; album: PlayingAlbum; me: Services; /** Shows the embedded player from the start. */ open: boolean; embed: React.ReactNode }) {
  const albumId = appleAlbumId(album.links.appleMusic);
  const access = useAppleAccess();
  const mode = applePlayback(albumId, access);
  if (mode === 'native') return <NativeAlbum recId={recId} album={album} me={me} embed={embed} />;
  return (
    <View style={{ gap: space.md }}>
      <FoldedPlayer album={album} me={me} open={open}>
        {embed}
      </FoldedPlayer>
      {mode === 'offer' ? (
        <>
          <Button label="Play the whole album here" kind="secondary" icon="play" onPress={() => void askAppleMusic()} style={{ alignSelf: 'flex-start' }} />
          <T v="small" soft>
            Uses your Apple Music subscription.
          </T>
        </>
      ) : null}
    </View>
  );
}

/** The record plays and pauses it. Once it has started, the track list below holds the rest of the controls (AlbumTrackControls). */
function NativeAlbum({ recId, album, me, embed }: { recId: string; album: PlayingAlbum; me: Services; embed: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  const play = usePickPlay(recId, album, me, () => setFailed(true));
  if (failed) {
    return (
      <View style={{ gap: space.md }}>
        <View style={{ gap: 2 }}>
          <T>Couldn't play this album here.</T>
          <T v="small" soft>
            Playing it here needs an active Apple Music subscription. The player below still works.
          </T>
        </View>
        {embed}
      </View>
    );
  }
  return <PlayRow album={album} me={me} play={play} />;
}
