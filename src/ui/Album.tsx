/** How an album is shown: its title and artist highlighted, the small facts, and where to play it. */
import React from 'react';
import { View } from 'react-native';
import type { Album, Me } from '../../shared/types';
import { shortDate } from '../../shared/day';
import { episodeLinkFor, linkFor, PODCAST_SERVICE_NAMES, PODCAST_SERVICES, SERVICE_NAMES, SERVICES, webItemAction } from '../../shared/links';
import { openLink } from '../lib/open';
import { Icon } from './Icon';
import { Button, Highlight, Row, T } from './kit';
import { radius, space, useColors } from './theme';

/** "1 hr 12 min" or "48 min". */
export function lengthLabel(ms: number | null): string | null {
  if (!ms || ms < 60_000) return null;
  const minutes = Math.round(ms / 60_000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`;
}

/** "3:42" for a track's length, or nothing when it isn't known. */
export const duration = (ms: number | null) => (ms ? `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}` : '');

/** The small facts about an album, one string each (`AlbumFacts` shows them as chips). */
function albumFactLines(a: Pick<Album, 'kind' | 'year' | 'genre' | 'trackCount' | 'tracks' | 'released' | 'durationMs'>): string[] {
  if (a.kind === 'episode') return ['Podcast episode', a.released ? shortDate(a.released) : null, lengthLabel(a.durationMs)].filter((x): x is string => !!x);
  if (a.kind === 'video') return ['Video'];
  if (a.kind === 'mix') return ['Mix'];
  const minutes = a.tracks.reduce((n, t) => n + (t.ms ?? 0), 0);
  return [a.year ? String(a.year) : null, a.genre, a.trackCount ? `${a.trackCount} songs` : null, lengthLabel(minutes)].filter((x): x is string => !!x);
}

/**
 * The small facts as a row of chips under the title. Each fact is its own chip, so a narrow phone
 * wraps between facts and never inside one.
 */
export function AlbumFacts({ album }: { album: Parameters<typeof albumFactLines>[0] }) {
  const c = useColors();
  const facts = albumFactLines(album);
  if (facts.length === 0) return null;
  return (
    <Row gap={space.sm} wrap>
      {facts.map((fact) => (
        <View
          key={fact}
          style={{ borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceOverArt, paddingHorizontal: space.md, paddingVertical: space.xs }}
        >
          <T v="small" soft>
            {fact}
          </T>
        </View>
      ))}
    </Row>
  );
}

export function AlbumTitle({ album, big }: { album: Pick<Album, 'title' | 'artist'>; big?: boolean }) {
  return (
    <View style={{ alignItems: 'flex-start' }}>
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
 * as small buttons under it. An episode with an audio file can also play right in the browser, on any device.
 */
export function OpenButtons({ album, me, hasPlayer }: { album: Album; me: Pick<Me, 'service' | 'podcastService'>; hasPlayer?: boolean }) {
  // A video or mix plays on the page it lives on, the same for everyone, on any device.
  if ((album.kind === 'video' || album.kind === 'mix') && album.links.other) {
    const url = album.links.other;
    return <Button label={webItemAction(album.kind, url)} icon="play" kind={hasPlayer ? 'secondary' : 'primary'} onPress={() => void openLink(url)} />;
  }
  const episode = album.kind === 'episode';
  const mine = episode ? episodeLinkFor(me.podcastService, album) : linkFor(me.service, album);
  const name = episode ? PODCAST_SERVICE_NAMES[me.podcastService] : SERVICE_NAMES[me.service];
  const others = episode
    ? PODCAST_SERVICES.filter((s) => s !== me.podcastService).map((s) => ({ label: PODCAST_SERVICE_NAMES[s], url: episodeLinkFor(s, album).url }))
    : SERVICES.filter((s) => s !== me.service).map((s) => ({ label: SERVICE_NAMES[s], url: linkFor(s, album).url }));
  const extra = [
    ...(episode && album.links.audio ? [{ label: 'Play in your browser', url: album.links.audio, icon: 'play' as const }] : []),
    ...(album.links.other ? [{ label: 'Original link', url: album.links.other, icon: 'external' as const }] : []),
  ];
  const mineLabel = `${mine.exact ? 'Open' : mine.showOnly ? 'Open the show' : 'Find it'} in ${name}`;
  // With a player on the page the links are a fallback, so they're one row of small buttons instead of a hero button and a heading.
  if (hasPlayer) {
    return (
      <View style={{ gap: space.sm }}>
        <Row gap={space.sm} wrap>
          <Button kind="secondary" small label={mineLabel} onPress={() => void openLink(mine.url)} />
          {others.map((o) => (
            <Button key={o.label} kind="secondary" small label={o.label} onPress={() => void openLink(o.url)} />
          ))}
          {extra.map((o) => (
            <Button key={o.label} kind="secondary" small icon={o.icon} label={o.label} onPress={() => void openLink(o.url)} />
          ))}
        </Row>
        {mine.hint ? (
          <T v="small" soft>
            {mine.hint}
          </T>
        ) : null}
      </View>
    );
  }
  return (
    <View style={{ gap: space.lg }}>
      <Button label={mineLabel} icon="play" onPress={() => void openLink(mine.url)} />
      {mine.hint ? (
        <T v="small" soft>
          {mine.hint}
        </T>
      ) : null}
      {others.length ? (
        // Left-aligned like the title, facts and note around it, so the card has one edge to read down.
        <View style={{ gap: space.sm }}>
          <T v="label">Or open in</T>
          <Row gap={space.sm} wrap>
            {others.map((o) => (
              <Button key={o.label} kind="secondary" small label={o.label} onPress={() => void openLink(o.url)} />
            ))}
          </Row>
        </View>
      ) : null}
      {extra.length ? (
        <Row gap={space.sm} wrap>
          {extra.map((o) => (
            <Button key={o.label} kind="secondary" small icon={o.icon} label={o.label} onPress={() => void openLink(o.url)} />
          ))}
        </Row>
      ) : null}
    </View>
  );
}

/**
 * What the sender said about it, as a quote with their name, then what it means to them. Their
 * favorite tracks are hearts in the tracklist, not text here.
 */
export function SenderNote({ note, from, own, meaning = '', featured }: { note: string; from: string; own?: boolean; meaning?: string; featured?: boolean }) {
  const c = useColors();
  if (!note && !meaning) return null;
  // On the album's own page the note is the pick's liner note: a card, labeled with whose it is.
  if (featured) {
    return (
      <View style={{ gap: space.md, padding: space.xl, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceOverArt }}>
        {note ? (
          <>
            <T v="label" color={c.accent}>
              {own ? 'Your note' : `${from}'s note`}
            </T>
            <T v="heading" style={{ fontStyle: 'italic' }}>
              “{note}”
            </T>
          </>
        ) : null}
        {meaning ? (
          <View style={{ gap: 2 }}>
            <T v="label">What it means to {own ? 'you' : from}</T>
            <T selectable>{meaning}</T>
          </View>
        ) : null}
      </View>
    );
  }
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
    </View>
  );
}
