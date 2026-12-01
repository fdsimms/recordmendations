/** How an album is shown: its title and artist highlighted, the small facts, and where to play it. */
import React from 'react';
import { Pressable, View } from 'react-native';
import type { Album } from '../../shared/types';
import { linkFor, SERVICE_NAMES, SERVICES, type Service } from '../../shared/links';
import { openLink } from '../lib/open';
import { Icon } from './Icon';
import { Button, Highlight, Row, T, tap } from './kit';
import { font, space, useColors } from './theme';

export function albumFacts(a: Pick<Album, 'year' | 'genre' | 'trackCount' | 'tracks'>): string {
  const minutes = a.tracks.reduce((n, t) => n + (t.ms ?? 0), 0) / 60_000;
  return [a.year, a.genre, a.trackCount ? `${a.trackCount} songs` : null, minutes > 1 ? `${Math.round(minutes)} min` : null].filter(Boolean).join(' · ');
}

export function AlbumTitle({ album, big }: { album: Pick<Album, 'title' | 'artist'>; big?: boolean }) {
  return (
    <View style={{ gap: 6, alignItems: 'flex-start' }}>
      <Highlight kind="title" v={big ? 'title' : 'heading'}>
        {album.title}
      </Highlight>
      <Highlight kind="artist" v={big ? 'heading' : 'body'}>
        {album.artist}
      </Highlight>
    </View>
  );
}

/** "Open in Spotify" for the person's own service, and the others as small links under it. */
export function OpenButtons({ album, service }: { album: Album; service: Service }) {
  const c = useColors();
  const mine = linkFor(service, album);
  const others = SERVICES.filter((s) => s !== service);
  return (
    <View style={{ gap: space.md }}>
      <Button label={`${mine.exact ? 'Open' : 'Find it'} in ${SERVICE_NAMES[service]}`} icon="play" onPress={() => void openLink(mine.url)} />
      <Row gap={space.lg} wrap style={{ justifyContent: 'center' }}>
        {others.map((s) => (
          <Pressable
            key={s}
            accessibilityRole="link"
            onPress={() => {
              tap();
              void openLink(linkFor(s, album).url);
            }}
            hitSlop={6}
          >
            <T v="small" color={c.accent} style={{ fontFamily: font.semi }}>
              {SERVICE_NAMES[s]}
            </T>
          </Pressable>
        ))}
        {album.links.other ? (
          <Pressable accessibilityRole="link" onPress={() => void openLink(album.links.other!)} hitSlop={6}>
            <Row gap={4}>
              <T v="small" color={c.accent} style={{ fontFamily: font.semi }}>
                Original link
              </T>
              <Icon name="external" size={13} color={c.accent} />
            </Row>
          </Pressable>
        ) : null}
      </Row>
    </View>
  );
}

/** What the sender said about it, as a quote with their name. */
export function SenderNote({ note, from }: { note: string; from: string }) {
  const c = useColors();
  if (!note) return null;
  return (
    <View style={{ borderLeftWidth: 3, borderLeftColor: c.pink, paddingLeft: space.md, gap: 2 }}>
      <T style={{ fontStyle: 'italic' }}>“{note}”</T>
      <T v="small" soft>
        {from}
      </T>
    </View>
  );
}
