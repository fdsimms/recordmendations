/**
 * The player on a pick's own screen, above the rating and note so you can listen and write without
 * leaving it. What plays comes from `playerFor` (shared/embed.ts): an episode with an audio file in
 * our own player (src/lib/player.tsx, which keeps going across screens), everything else in the
 * service's embedded player. A pick with neither shows nothing here and keeps the "Open in..." button.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { playerFor, type Player } from '../../shared/embed';
import type { Album, Me } from '../../shared/types';
import { RATES, usePlayer } from '../lib/player';
import { AppleMusicAlbumPlayer } from './AppleMusicAlbumPlayer';
import { EmbedPlayer } from './EmbedPlayer';
import { Icon } from './Icon';
import { Button, Card, Row, T, tap } from './kit';
import { Scrubber } from './Scrubber';
import { Transcript } from './Transcript';
import { font, radius, space, useColors } from './theme';

/** Embedded players that play only a preview until the person signs in to that service inside the player. */
const NEEDS_SIGN_IN = new Set(['Spotify', 'Apple Music', 'Apple Podcasts']);

export function hasInAppPlayer(album: Pick<Album, 'kind' | 'links'>, me: Pick<Me, 'service' | 'podcastService'>): boolean {
  return playerFor(album, me) !== null;
}

/** What pinning a moment of an episode needs from the screen: where it goes and what is pinned now. */
export interface PinProps {
  onPin: (at: number) => void;
  pinnedAt: number | null;
}

export function MediaPlayer({ recId, album, me, pin }: { recId: string; album: Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links'>; me: Pick<Me, 'service' | 'podcastService' | 'showTranscripts'>; pin?: PinProps }) {
  const player = playerFor(album, me);
  if (player?.type === 'audio') return <EpisodePlayer recId={recId} url={player.url} album={album} transcripts={me.showTranscripts} pin={pin} />;
  // An episode that only plays in a service's own player can't be followed or jumped in, but its transcript can still be read and pinned from.
  const reading = album.kind === 'episode' && me.showTranscripts ? <Transcript recId={recId} track={null} mine={false} pin={pin} /> : null;
  if (!player) return reading;
  // An album for someone who listens in Apple Music plays in the app once Apple Music is allowed (AppleMusicAlbumPlayer).
  if (player.type === 'embed' && player.source === 'Apple Music' && album.kind === 'album') return <AppleMusicAlbumPlayer recId={recId} album={album} embed={<EmbedBlock player={player} />} />;
  return (
    <View style={{ gap: space.lg }}>
      <EmbedBlock player={player} />
      {reading}
    </View>
  );
}

function EmbedBlock({ player }: { player: Extract<Player, { type: 'embed' }> }) {
  return (
    <View style={{ gap: space.sm }}>
      <EmbedPlayer player={player} />
      <T v="small" soft>
        Plays from {player.source}
      </T>
      {NEEDS_SIGN_IN.has(player.source) ? (
        <T v="small" soft>
          Sign in to {player.source} in the player to hear it in full.
        </T>
      ) : null}
    </View>
  );
}

function EpisodePlayer({ recId, url, album, transcripts, pin }: { recId: string; url: string; album: Pick<Album, 'title' | 'artist' | 'artworkUrl'>; transcripts: boolean; pin?: PinProps }) {
  const p = usePlayer();
  const c = useColors();
  const mine = p.track?.recId === recId && p.track.url === url;
  const track = { recId, url, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl };
  const start = () => p.load(track);
  // Shown whether or not it is playing: a line can be tapped to start there.
  const transcript = transcripts ? <Transcript recId={recId} track={track} mine={mine} pin={pin} /> : null;
  if (!mine) {
    return (
      <View style={{ gap: space.lg }}>
        <Button label="Play episode" icon="play" onPress={start} />
        {transcript}
      </View>
    );
  }
  const nextRate = RATES[(RATES.indexOf(p.rate) + 1) % RATES.length];
  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Scrubber position={p.position} duration={p.duration} onSeek={p.seek} />
        <Row gap={space.xl} style={{ justifyContent: 'center' }}>
          <SkipButton label="Back 15 seconds" text="-15" onPress={() => p.skip(-15)} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={p.playing ? 'Pause' : 'Play'}
            onPress={() => {
              tap();
              p.toggle();
            }}
            style={({ pressed }) => ({ width: 64, height: 64, borderRadius: radius.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
          >
            <Icon name={p.playing ? 'pause' : 'play'} size={26} color={c.onPrimary} fill={c.onPrimary} />
          </Pressable>
          <SkipButton label="Forward 30 seconds" text="+30" onPress={() => p.skip(30)} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <Button small kind="secondary" label={`${p.rate}x`} accessibilityLabel={`Speed ${p.rate}x. Change to ${nextRate}x`} onPress={() => p.setRate(nextRate)} />
          <T v="small" soft style={{ flexShrink: 1, textAlign: 'right' }}>
            Keeps playing with the screen off
          </T>
        </Row>
      </Card>
      {transcript}
    </View>
  );
}

function SkipButton({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ width: 48, height: 48, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <T v="small" style={{ fontFamily: font.semi }}>
        {text}
      </T>
    </Pressable>
  );
}
