/**
 * A pinned moment of a podcast episode, where a comment points at it: the time, the words said there
 * and, when the episode plays in the app's own player, a button that listens from that spot. The
 * words are the show's transcript, copied onto the comment by the server when it was written.
 * `PinnedMoment` is the same thing in the comment box, before it is sent.
 */
import React from 'react';
import { View } from 'react-native';
import { formatClock, playerFor } from '../../shared/embed';
import { momentText } from '../../shared/transcript';
import type { Album, Comment, Me } from '../../shared/types';
import { usePlayer } from '../lib/player';
import { useApi } from '../lib/useApi';
import { Icon } from './Icon';
import type { TranscriptResponse } from './Transcript';
import { Button, IconButton, Row, T } from './kit';
import { radius, space, useColors } from './theme';

type EpisodeAlbum = Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links'>;

function Frame({ at, text, action }: { at: number; text: string | null; action?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.bg, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: space.md, gap: space.sm }}>
      <Row gap={space.xs}>
        <Icon name="clock" size={14} color={c.inkSoft} />
        <T v="small" soft>
          {formatClock(at)}
        </T>
      </Row>
      {text ? <T selectable>{text}</T> : null}
      {action}
    </View>
  );
}

export function MomentQuote({ recId, album, me, moment }: { recId: string; album: EpisodeAlbum; me: Pick<Me, 'service' | 'podcastService'>; moment: NonNullable<Comment['moment']> }) {
  const p = usePlayer();
  const player = playerFor(album, me);
  const audio = player?.type === 'audio' ? player.url : null;
  return (
    <Frame
      at={moment.at}
      text={moment.text}
      action={
        audio ? (
          <Row>
            <Button small kind="secondary" label="Listen to this part" icon="play" onPress={() => p.load({ recId, url: audio, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl }, moment.at)} />
          </Row>
        ) : null
      }
    />
  );
}

export function PinnedMoment({ recId, at, onRemove }: { recId: string; at: number; onRemove: () => void }) {
  const { data } = useApi<TranscriptResponse>(`/recs/${recId}/transcript`);
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="small" soft>
          Pinned to your comment
        </T>
        <IconButton icon="close" size={16} color={c.inkFaint} label="Remove the pinned moment" onPress={onRemove} />
      </Row>
      <Frame at={at} text={data ? momentText(data.lines, at) : null} />
    </View>
  );
}
