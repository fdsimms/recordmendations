/** How an album is shown: its title and artist highlighted, the small facts, and where to play it. */
import React from 'react';
import { View } from 'react-native';
import type { Album, Me } from '../../shared/types';
import { shortDate } from '../../shared/day';
import { episodeLinkFor, linkFor, PODCAST_SERVICE_NAMES, PODCAST_SERVICES, SERVICE_NAMES, SERVICES, webItemAction } from '../../shared/links';
import { openLink } from '../lib/open';
import { Highlight } from './Highlight';
import { Icon } from './Icon';
import { Button, Row, T } from './kit';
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
function albumFactLines(a: Pick<Album, 'kind' | 'year' | 'genre' | 'trackCount' | 'tracks' | 'released' | 'durationMs'>, short?: boolean): string[] {
  if (a.kind === 'episode') return ['Podcast episode', a.released ? shortDate(a.released) : null, lengthLabel(a.durationMs)].filter((x): x is string => !!x);
  if (a.kind === 'video') return ['Video'];
  if (a.kind === 'mix') return ['Mix'];
  const minutes = a.tracks.reduce((n, t) => n + (t.ms ?? 0), 0);
  return [a.year ? String(a.year) : null, a.genre, a.trackCount && !short ? `${a.trackCount} ${a.trackCount === 1 ? 'song' : 'songs'}` : null, lengthLabel(minutes)].filter((x): x is string => !!x);
}

/**
 * The small facts as a row of chips under the title. Each fact is its own chip, so a narrow phone
 * wraps between facts and never inside one. `short` leaves out the song count, so they fit on one line.
 */
export function AlbumFacts({ album, short }: { album: Parameters<typeof albumFactLines>[0]; short?: boolean }) {
  const c = useColors();
  const facts = albumFactLines(album, short);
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

/** `level` makes the title a heading (see `T`); without it, it's a name inside something else. */
export function AlbumTitle({ album, big, level }: { album: Pick<Album, 'title' | 'artist'>; big?: boolean; level?: 1 | 2 }) {
  return (
    <View style={{ alignItems: 'flex-start' }}>
      <Highlight kind="title" v={big ? 'title' : 'heading'} level={level}>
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
 * `mineOnly` keeps to the person's own service (Today, where the rest are a tap away on the album's page),
 * plus the original link when their service can only be searched for it.
 */
export function OpenButtons({ album, me, hasPlayer, mineOnly }: { album: Album; me: Pick<Me, 'service' | 'podcastService'>; hasPlayer?: boolean; mineOnly?: boolean }) {
  // A video or mix plays on the page it lives on, the same for everyone, on any device.
  if ((album.kind === 'video' || album.kind === 'mix') && album.links.other) {
    const url = album.links.other;
    return <Button label={webItemAction(album.kind, url)} icon="play" kind={hasPlayer ? 'secondary' : 'primary'} onPress={() => void openLink(url)} />;
  }
  const episode = album.kind === 'episode';
  const mine = episode ? episodeLinkFor(me.podcastService, album) : linkFor(me.service, album);
  const name = episode ? PODCAST_SERVICE_NAMES[me.podcastService] : SERVICE_NAMES[me.service];
  const others = mineOnly ? [] : episode
    ? PODCAST_SERVICES.filter((s) => s !== me.podcastService).map((s) => ({ label: PODCAST_SERVICE_NAMES[s], url: episodeLinkFor(s, album).url }))
    : SERVICES.filter((s) => s !== me.service).map((s) => ({ label: SERVICE_NAMES[s], url: linkFor(s, album).url }));
  const extra = [
    ...(episode && album.links.audio && !mineOnly ? [{ label: 'Play in your browser', url: album.links.audio, icon: 'play' as const }] : []),
    ...(album.links.other && !(mineOnly && mine.exact) ? [{ label: 'Original link', url: album.links.other, icon: 'external' as const }] : []),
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
          <T level={2} v="label">Or open in</T>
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
 * What the sender said about it, on the album's own page: the pick's liner note, in a card labeled
 * with whose it is, then what it means to them. Their favorite tracks are hearts in the tracklist,
 * not text here. (Today has the short version, `PickedBy`.)
 */
export function SenderNote({ note, from, meaning }: { note: string; from: string; meaning: string }) {
  const c = useColors();
  if (!note && !meaning) return null;
  return (
    <View style={{ gap: space.md, padding: space.xl, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceOverArt }}>
      {note ? (
        <>
          <T level={2} v="label" color={c.accent}>
            {from}'s note
          </T>
          <T v="heading" style={{ fontStyle: 'italic' }}>
            “{note}”
          </T>
        </>
      ) : null}
      {meaning ? <Meaning to={from} meaning={meaning} /> : null}
    </View>
  );
}

/** Your own note on an album you sent, as others will read it. */
export function OwnNote({ note, meaning }: { note: string; meaning: string }) {
  const c = useColors();
  if (!note && !meaning) return null;
  return (
    <View style={{ gap: space.md }}>
      {note ? (
        <View style={{ borderLeftWidth: 3, borderLeftColor: c.pink, paddingLeft: space.md, gap: 2 }}>
          <T style={{ fontStyle: 'italic' }}>“{note}”</T>
          <T v="small" soft>
            Your note
          </T>
        </View>
      ) : null}
      {meaning ? <Meaning to="you" meaning={meaning} /> : null}
    </View>
  );
}

function Meaning({ to, meaning }: { to: string; meaning: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T level={3} v="label">What it means to {to}</T>
      <T selectable>{meaning}</T>
    </View>
  );
}
