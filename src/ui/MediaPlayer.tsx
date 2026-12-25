/**
 * The player on a pick's own screen, above the rating and note so you can listen and write without
 * leaving it. What plays comes from `playerFor` (shared/embed.ts): an episode with an audio file in
 * our own player (src/lib/player.tsx, which keeps going across screens), a YouTube video on the TV
 * (src/screens/Tv.tsx) unless that's off in Settings, everything else in the
 * service's embedded player. A pick with neither shows only the button that opens it in their own service.
 * Beside that button is the way to add it to Up next.
 */
import React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { playerFor, type Player, youtubeId } from '../../shared/embed';
import type { Me } from '../../shared/types';
import { pickOf } from '../../shared/upNext';
import { type Playable, usePickPlay } from '../lib/pickPlay';
import { usePlayer } from '../lib/player';
import { AddablePick } from './AddToUpNext';
import { AppleMusicAlbumPlayer } from './AppleMusicAlbumPlayer';
import { EmbedPlayer } from './EmbedPlayer';
import { SkipButton, SpeedButton } from './EpisodeControls';
import { FoldedPlayer } from './FoldedPlayer';
import { Icon } from './Icon';
import { Card, Row, T, tap } from './kit';
import { OwnPlace, PlayRow } from './PlayRow';
import { Scrubber } from './Scrubber';
import { Transcript } from './Transcript';
import { radius, space, useColors } from './theme';

/** Embedded players that play only a preview until the person signs in to that service inside the player. */
const NEEDS_SIGN_IN = new Set(['Spotify', 'Apple Music', 'Apple Podcasts']);

type Services = Pick<Me, 'service' | 'podcastService' | 'recordPlayer'>;

/** What pinning a moment of an episode needs from the screen: where it goes and what is pinned now. */
export interface PinProps {
  onPin: (at: number) => void;
  pinnedAt: number | null;
}

interface Props {
  recId: string;
  album: Playable;
  me: Services & Pick<Me, 'showTranscripts'>;
  pin?: PinProps;
  /** The page was opened to play it. */
  open: boolean;
}

export function MediaPlayer(props: Props) {
  return (
    <AddablePick value={pickOf(props.recId, props.album)}>
      <ItsPlayer {...props} />
    </AddablePick>
  );
}

function ItsPlayer({ recId, album, me, pin, open }: Props) {
  const player = playerFor(album, me);
  if (player?.type === 'audio') return <EpisodePlayer recId={recId} url={player.url} album={album} me={me} transcripts={me.showTranscripts} pin={pin} />;
  if (me.recordPlayer && youtubeId(album)) return <Watch recId={recId} album={album} me={me} />;
  // An episode that only plays in a service's own player can't be followed or jumped in, but its transcript can still be read and pinned from.
  const reading = album.kind === 'episode' && me.showTranscripts ? <Transcript recId={recId} track={null} mine={false} pin={pin} /> : null;
  if (!player) {
    return (
      <View style={{ gap: space.lg }}>
        <PlayRow album={album} me={me} play={null} />
        {reading}
      </View>
    );
  }
  // An album for someone who listens in Apple Music plays in the app once Apple Music is allowed (AppleMusicAlbumPlayer).
  if (album.kind === 'album' && player.source === 'Apple Music') return <AppleMusicAlbumPlayer recId={recId} album={album} me={me} open={open} embed={<EmbedBlock player={player} />} />;
  if (album.kind === 'album' && player.source === 'Spotify') {
    return (
      <FoldedPlayer album={album} me={me} open={open}>
        <EmbedBlock player={player} />
      </FoldedPlayer>
    );
  }
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        <EmbedBlock player={player} />
        <OwnPlace album={album} me={me} />
      </View>
      {reading}
    </View>
  );
}

/** The way to the TV. */
function Watch({ recId, album, me }: { recId: string; album: Playable; me: Services }) {
  return <PlayRow album={album} me={me} play={usePickPlay(recId, album, me)} />;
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

function EpisodePlayer({ recId, url, album, me, transcripts, pin }: { recId: string; url: string; album: Playable; me: Services; transcripts: boolean; pin?: PinProps }) {
  const p = usePlayer();
  const c = useColors();
  const mine = p.track?.recId === recId && p.track.url === url;
  const track = { recId, url, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl };
  const play = usePickPlay(recId, album, me);
  // Shown whether or not it is playing: a line can be tapped to start there.
  const transcript = transcripts ? <Transcript recId={recId} track={track} mine={mine} pin={pin} /> : null;
  if (!mine) {
    return (
      <View style={{ gap: space.lg }}>
        <PlayRow album={album} me={me} play={play} />
        {transcript}
      </View>
    );
  }
  return (
    <View style={{ gap: space.lg }}>
      {/* The way back to the tape deck. */}
      {play?.deck ? <PlayRow album={album} me={me} play={play} /> : null}
      <Card>
        <Scrubber position={p.position} duration={p.duration} onSeek={p.seek} />
        <Row gap={space.xl} style={{ justifyContent: 'center' }}>
          <SkipButton label="Back 15 seconds" text="-15" onPress={() => p.skip(-15)} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={p.playing ? 'Pause' : 'Play'}
            aria-busy={p.waiting}
            onPress={() => {
              tap();
              p.toggle();
            }}
            style={({ pressed }) => ({ width: 64, height: 64, borderRadius: radius.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
          >
            {p.waiting ? <ActivityIndicator color={c.onPrimary} /> : <Icon name={p.playing ? 'pause' : 'play'} size={26} color={c.onPrimary} fill={c.onPrimary} />}
          </Pressable>
          <SkipButton label="Forward 30 seconds" text="+30" onPress={() => p.skip(30)} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <SpeedButton />
          <T v="small" soft style={{ flexShrink: 1, textAlign: 'right' }}>
            Keeps playing with the screen off
          </T>
        </Row>
      </Card>
      {play?.deck ? null : <OwnPlace album={album} me={me} />}
      {transcript}
    </View>
  );
}
