/**
 * An album for someone who listens in Apple Music. Once Apple Music is allowed it plays in the app
 * through MusicKit, on their subscription, with our own controls and the lock screen's. Before that
 * it is Apple's embedded player with an offer to allow Apple Music, and wherever MusicKit can't play
 * it (no subscription, not on the iPhone app, a denied permission) it stays the embedded player, so
 * there's always something to press. `embed` is the embedded player, drawn by MediaPlayer.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { appleAlbumId, applePlayback } from '../../shared/appleMusic';
import type { Album } from '../../shared/types';
import { appleMusicAccess, askAppleMusic, pauseAppleMusic, playAppleAlbum, resumeAppleMusic, seekAppleMusic, skipAppleMusic, useApplePlayer, type MusicAccess } from '../lib/appleMusic';
import { setAppleNowPlaying } from '../lib/appleNowPlaying';
import { usePlayer } from '../lib/player';
import { Icon } from './Icon';
import { Button, Card, IconButton, Row, T, tap } from './kit';
import { Scrubber } from './Scrubber';
import { radius, space, useColors } from './theme';

export function AppleMusicAlbumPlayer({ recId, album, embed }: { recId: string; album: Pick<Album, 'links' | 'title' | 'artist' | 'artworkUrl'>; embed: React.ReactNode }) {
  const albumId = appleAlbumId(album.links.appleMusic);
  const [access, setAccess] = useState<MusicAccess>(appleMusicAccess);
  const mode = applePlayback(albumId, access);
  if (mode === 'embed' || !albumId) return <>{embed}</>;
  if (mode === 'offer') {
    return (
      <View style={{ gap: space.md }}>
        {embed}
        <Button label="Play the whole album here" kind="secondary" icon="play" onPress={async () => setAccess(await askAppleMusic())} style={{ alignSelf: 'flex-start' }} />
        <T v="small" soft>
          Uses your Apple Music subscription.
        </T>
      </View>
    );
  }
  return <NativeAlbum recId={recId} albumId={albumId} album={album} embed={embed} />;
}

function NativeAlbum({ recId, albumId, album, embed }: { recId: string; albumId: string; album: Pick<Album, 'title' | 'artist' | 'artworkUrl'>; embed: React.ReactNode }) {
  const c = useColors();
  const episode = usePlayer();
  const p = useApplePlayer(albumId);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const mine = !!p?.mine;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const start = () =>
    run(async () => {
      // One thing plays at a time: an episode in our own player stops for the album.
      episode.stop();
      await playAppleAlbum(albumId, 0);
      setAppleNowPlaying({ recId, albumId, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl });
    });

  return (
    <View style={{ gap: space.md }}>
      {!mine ? (
        <Button label="Play album" icon="play" onPress={() => void start()} busy={busy} />
      ) : (
        <Card>
          <T numberOfLines={1}>{p!.title}</T>
          <Scrubber position={p!.position} duration={p!.duration} onSeek={seekAppleMusic} />
          <Row gap={space.xl} style={{ justifyContent: 'center' }}>
            <IconButton icon="skipPrevious" filled size={28} label="Previous track" onPress={() => void run(() => skipAppleMusic(-1))} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={p!.playing ? 'Pause' : 'Play'}
              onPress={() => {
                tap();
                if (p!.playing) pauseAppleMusic();
                else void run(resumeAppleMusic);
              }}
              style={({ pressed }) => ({ width: 64, height: 64, borderRadius: radius.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
            >
              <Icon name={p!.playing ? 'pause' : 'play'} size={26} color={c.onPrimary} fill={c.onPrimary} />
            </Pressable>
            <IconButton icon="skipNext" filled size={28} label="Next track" onPress={() => void run(() => skipAppleMusic(1))} />
          </Row>
        </Card>
      )}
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
