/** How an album is shown: its title and artist highlighted, the small facts, and where to open it. */
import React from 'react';
import { View } from 'react-native';
import type { Album, Me } from '../../shared/types';
import { shortDate } from '../../shared/day';
import { TITLE_MIN, titleMarkSize } from '../../shared/hero';
import { episodeLinkFor, linkFor, PODCAST_SERVICE_NAMES, PODCAST_SERVICES, SERVICE_NAMES, SERVICES, webItemAction } from '../../shared/links';
import { openLink } from '../lib/open';
import { Facts } from './Facts';
import { Highlight } from './Highlight';
import type { IconName } from './Icon';
import { Button, Row, Section } from './kit';
import { markPad } from './marks';
import { space } from './theme';

/** "1 hr 12 min" or "48 min". */
export function lengthLabel(ms: number | null): string | null {
  if (!ms || ms < 60_000) return null;
  const minutes = Math.round(ms / 60_000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`;
}

/** "3:42" for a track's length, or nothing when it isn't known. */
export const duration = (ms: number | null) => (ms ? `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}` : '');

/** The small facts about an album, one string each. */
function albumFactLines(a: Pick<Album, 'kind' | 'year' | 'genre' | 'trackCount' | 'tracks' | 'released' | 'durationMs'>, short?: boolean): string[] {
  if (a.kind === 'episode') return ['Podcast episode', a.released ? shortDate(a.released) : null, lengthLabel(a.durationMs)].filter((x): x is string => !!x);
  if (a.kind === 'video') return ['Video'];
  if (a.kind === 'mix') return ['Mix'];
  const minutes = a.tracks.reduce((n, t) => n + (t.ms ?? 0), 0);
  return [a.year ? String(a.year) : null, a.genre, a.trackCount && !short ? `${a.trackCount} ${a.trackCount === 1 ? 'song' : 'songs'}` : null, lengthLabel(minutes)].filter((x): x is string => !!x);
}

/** An album's small facts, under its title. `short` leaves out the song count, so they fit on one line. */
export function AlbumFacts({ album, short }: { album: Parameters<typeof albumFactLines>[0]; short?: boolean }) {
  return <Facts facts={albumFactLines(album, short)} />;
}

/** The title and artist in highlighter, as big as `width` allows. `level` makes the title a heading (see `T`); without it, it's a name inside something else. */
export function AlbumTitle({ album, level, width }: { album: Pick<Album, 'title' | 'artist'>; level?: 1 | 2; width: number }) {
  const size = titleMarkSize(album.title, width - markPad(TITLE_MIN) * 2);
  return (
    <View style={{ alignItems: 'flex-start' }}>
      <Highlight kind="title" size={size} level={level}>
        {album.title}
      </Highlight>
      <Highlight kind="artist" size={size > 40 ? 28 : 22}>
        {album.artist}
      </Highlight>
    </View>
  );
}

type Playable = Pick<Album, 'kind' | 'title' | 'artist' | 'links'>;
type Services = Pick<Me, 'service' | 'podcastService'>;
interface Place {
  label: string;
  url: string;
  icon?: IconName;
}

/**
 * Where this person listens to it: their own service (their podcast app, for an episode), or the page
 * a video or mix lives on, the same for everyone. `hint` says why it's only a search, and `original`
 * is the link it was sent with, when their own service can only be searched for it.
 */
export function ownPlace(album: Playable, me: Services): Place & { hint?: string; original?: string } {
  if ((album.kind === 'video' || album.kind === 'mix') && album.links.other) return { label: webItemAction(album.kind, album.links.other), url: album.links.other };
  const episode = album.kind === 'episode';
  const mine = episode ? episodeLinkFor(me.podcastService, album) : linkFor(me.service, album);
  const name = episode ? PODCAST_SERVICE_NAMES[me.podcastService] : SERVICE_NAMES[me.service];
  return {
    label: `${mine.exact ? 'Open' : mine.showOnly ? 'Open the show' : 'Find it'} in ${name}`,
    url: mine.url,
    hint: mine.hint,
    original: mine.exact ? undefined : album.links.other ?? undefined,
  };
}

/** Everywhere else it can be opened. An episode with an audio file can also play right in the browser, on any device. */
function otherPlaces(album: Playable, me: Services): Place[] {
  if ((album.kind === 'video' || album.kind === 'mix') && album.links.other) return [];
  const services =
    album.kind === 'episode'
      ? PODCAST_SERVICES.filter((s) => s !== me.podcastService).map((s) => ({ label: PODCAST_SERVICE_NAMES[s], url: episodeLinkFor(s, album).url }))
      : SERVICES.filter((s) => s !== me.service).map((s) => ({ label: SERVICE_NAMES[s], url: linkFor(s, album).url }));
  return [
    ...services,
    ...(album.kind === 'episode' && album.links.audio ? [{ label: 'Play in your browser', url: album.links.audio, icon: 'play' as const }] : []),
    ...(album.links.other ? [{ label: 'Original link', url: album.links.other, icon: 'external' as const }] : []),
  ];
}

/** The services that aren't the person's own, as a row of small buttons at the end of an album's page. */
export function OtherPlaces({ album, me }: { album: Playable; me: Services }) {
  const places = otherPlaces(album, me);
  if (!places.length) return null;
  return (
    <Section big title="Open it somewhere else">
      <Row gap={space.sm} wrap>
        {places.map((o) => (
          <Button key={o.label} kind="secondary" small icon={o.icon} label={o.label} onPress={() => void openLink(o.url)} />
        ))}
      </Row>
    </Section>
  );
}
