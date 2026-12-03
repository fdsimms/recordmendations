/** How an album is shown: its title and artist highlighted, the small facts, and where to play it. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { trackKey, type Album, type Me, type Track } from '../../shared/types';
import { shortDate } from '../../shared/day';
import { episodeLinkFor, linkFor, PODCAST_SERVICE_NAMES, PODCAST_SERVICES, SERVICE_NAMES, SERVICES, webItemAction } from '../../shared/links';
import { openLink } from '../lib/open';
import { Icon } from './Icon';
import { Button, Highlight, Row, T, tap } from './kit';
import { font, space, useColors } from './theme';

/** "1 hr 12 min" or "48 min". */
export function lengthLabel(ms: number | null): string | null {
  if (!ms || ms < 60_000) return null;
  const minutes = Math.round(ms / 60_000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`;
}

export function albumFacts(a: Pick<Album, 'kind' | 'year' | 'genre' | 'trackCount' | 'tracks' | 'released' | 'durationMs'>): string {
  if (a.kind === 'episode') return ['Podcast episode', a.released ? shortDate(a.released) : null, lengthLabel(a.durationMs)].filter(Boolean).join(' · ');
  if (a.kind === 'video') return 'Video';
  if (a.kind === 'mix') return 'Mix';
  const minutes = a.tracks.reduce((n, t) => n + (t.ms ?? 0), 0);
  return [a.year, a.genre, a.trackCount ? `${a.trackCount} songs` : null, lengthLabel(minutes)].filter(Boolean).join(' · ');
}

export function AlbumTitle({ album, big }: { album: Pick<Album, 'title' | 'artist'>; big?: boolean }) {
  return (
    <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
      <Highlight kind="title" v={big ? 'title' : 'heading'}>
        {album.title}
      </Highlight>
      <Highlight kind="artist" v={big ? 'heading' : 'body'}>
        {album.artist}
      </Highlight>
    </View>
  );
}

/**
 * "Open in Spotify" for the person's own service (their podcast app, for an episode), and the others
 * as small links under it. An episode with an audio file can also play right in the browser, on any device.
 */
export function OpenButtons({ album, me }: { album: Album; me: Pick<Me, 'service' | 'podcastService'> }) {
  const c = useColors();
  // A video or mix plays on the page it lives on, the same for everyone, on any device.
  if ((album.kind === 'video' || album.kind === 'mix') && album.links.other) {
    const url = album.links.other;
    return <Button label={webItemAction(album.kind, url)} icon="play" onPress={() => void openLink(url)} />;
  }
  const episode = album.kind === 'episode';
  const mine = episode ? episodeLinkFor(me.podcastService, album) : linkFor(me.service, album);
  const name = episode ? PODCAST_SERVICE_NAMES[me.podcastService] : SERVICE_NAMES[me.service];
  const others = episode
    ? PODCAST_SERVICES.filter((s) => s !== me.podcastService).map((s) => ({ label: PODCAST_SERVICE_NAMES[s], url: episodeLinkFor(s, album).url }))
    : SERVICES.filter((s) => s !== me.service).map((s) => ({ label: SERVICE_NAMES[s], url: linkFor(s, album).url }));
  const extra = [
    ...(episode && album.links.audio ? [{ label: 'Play in your browser', url: album.links.audio }] : []),
    ...(album.links.other ? [{ label: 'Original link', url: album.links.other }] : []),
  ];
  return (
    <View style={{ gap: space.lg }}>
      <Button label={`${mine.exact ? 'Open' : mine.showOnly ? 'Open the show' : 'Find it'} in ${name}`} icon="play" onPress={() => void openLink(mine.url)} />
      <Row gap={space.lg} wrap style={{ justifyContent: 'center' }}>
        {[...others, ...extra].map((o) => (
          <Pressable
            key={o.label}
            accessibilityRole="link"
            onPress={() => {
              tap();
              void openLink(o.url);
            }}
            hitSlop={6}
          >
            <T v="small" color={c.accent} style={{ fontFamily: font.semi }}>
              {o.label}
            </T>
          </Pressable>
        ))}
      </Row>
    </View>
  );
}

/**
 * What the sender said about it, as a quote with their name, then what it means to them and the
 * tracks they love most (`tracks` are the album's, so a key can be shown as a title).
 */
export function SenderNote({ note, from, own, meaning = '', favoriteTracks = [], tracks = [] }: { note: string; from: string; own?: boolean; meaning?: string; favoriteTracks?: string[]; tracks?: Track[] }) {
  const c = useColors();
  const favorites = tracks.filter((t) => favoriteTracks.includes(trackKey(t))).map((t) => t.title);
  if (!note && !meaning && favorites.length === 0) return null;
  return (
    <View style={{ gap: space.md }}>
      {note ? (
        <View style={{ borderLeftWidth: 3, borderLeftColor: c.pink, paddingLeft: space.md, gap: 2 }}>
          <T style={{ fontStyle: 'italic' }}>“{note}”</T>
          <T v="small" soft>
            {own ? 'Your note' : from}
          </T>
        </View>
      ) : null}
      {meaning ? (
        <View style={{ gap: 2 }}>
          <T v="label">What it means to {own ? 'you' : from}</T>
          <T selectable>{meaning}</T>
        </View>
      ) : null}
      {favorites.length ? (
        <View style={{ gap: 2 }}>
          <T v="label">{own ? 'Your' : `${from}'s`} favorite tracks</T>
          <T>{favorites.join(', ')}</T>
        </View>
      ) : null}
    </View>
  );
}
