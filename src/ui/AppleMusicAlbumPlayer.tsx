/**
 * An album for someone who listens in Apple Music. Once Apple Music is allowed it plays in the app
 * through MusicKit, on their subscription, with the lock screen's controls and the track list's (Rec.tsx). Before that
 * it is Apple's embedded player with an offer to allow Apple Music, and wherever MusicKit can't play
 * it (no subscription, not on the iPhone app, a denied permission) it stays the embedded player, so
 * there's always something to press. `embed` is the embedded player, drawn by MediaPlayer.
 */
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { appleAlbumId, applePlayback } from '../../shared/appleMusic';
import type { Me } from '../../shared/types';
import { askAppleMusic, useAppleAccess } from '../lib/appleMusic';
import { setAppleRefused, useAppleRefused } from '../lib/appleRefused';
import { type Playable, usePickPlay } from '../lib/pickPlay';
import { useBusy } from '../lib/useBusy';
import { FoldedPlayer } from './FoldedPlayer';
import { Button, T } from './kit';
import { PlayRow } from './PlayRow';
import { space } from './theme';

type Services = Pick<Me, 'service' | 'podcastService' | 'recordPlayer'>;

export function AppleMusicAlbumPlayer({ recId, album, me, open, embed }: { recId: string; album: Playable; me: Services; /** Shows the embedded player from the start. */ open: boolean; embed: React.ReactNode }) {
  const albumId = appleAlbumId(album.links.appleMusic);
  const access = useAppleAccess();
  const mode = applePlayback(albumId, access);
  const [asking, ask] = useBusy();
  if (mode === 'native') return <NativeAlbum recId={recId} album={album} me={me} embed={embed} />;
  return (
    <View style={{ gap: space.md }}>
      <FoldedPlayer album={album} me={me} open={open}>
        {embed}
      </FoldedPlayer>
      {mode === 'offer' ? (
        <>
          <Button label="Play the whole album here" kind="secondary" icon="play" busy={asking} onPress={() => void ask(askAppleMusic)} style={{ alignSelf: 'flex-start' }} />
          <T v="small" soft>
            Uses your Apple Music subscription.
          </T>
        </>
      ) : null}
    </View>
  );
}

/** The record plays and pauses it. Once it has started, the track list below holds the rest of the controls (AlbumTrackControls). */
function NativeAlbum({ recId, album, me, embed }: { recId: string; album: Playable; me: Services; embed: React.ReactNode }) {
  const albumId = appleAlbumId(album.links.appleMusic);
  const failed = useAppleRefused(albumId);
  const play = usePickPlay(recId, album, me, () => setAppleRefused(albumId));
  // Tried afresh the next time the page is opened.
  useEffect(() => () => setAppleRefused(null), []);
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
